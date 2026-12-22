package com.sky.core.util;

import org.springframework.beans.BeanUtils;
import org.springframework.web.multipart.MultipartFile;

import java.lang.reflect.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

import static com.sky.core.util.StringUtils.cleanJavaDocDescription;

/**
 * 泛型类型解析工具类
 * <p>
 * 支持解析如 {@code Result<UserDTO>}、{@code Page<List<OrderVO>>} 等嵌套泛型，
 * 自动绑定 {@link TypeVariable} 至真实实参类型，生成 JSON 示例模板与响应字段清单。
 * </p>
 */
public class GenericTypeResolverUtils {

    private static final int MAX_DEPTH = 4;

    /**
     * 判断参数类型是否为文件上传类型
     *
     * @param clazz 参数 Class
     * @return 是否为 MultipartFile 或其数组/集合
     */
    public static boolean isMultipartType(Class<?> clazz) {
        if (clazz == null) {
            return false;
        }
        if (MultipartFile.class.isAssignableFrom(clazz)) {
            return true;
        }
        return clazz.isArray() && MultipartFile.class.isAssignableFrom(clazz.getComponentType());
    }

    /**
     * 生成支持泛型实参展开的 JSON 示例对象
     *
     * @param type 反射 Type（支持 ParameterizedType / Class）
     * @return 可被 Jackson 序列化的模板对象
     */
    public static Object generateTemplate(Type type) {
        return generateTemplate(type, Collections.emptyMap(), 0);
    }

    /**
     * 分析支持泛型实参展开的响应字段明细（格式：name|type|description）
     *
     * @param type   返回泛型 Type
     * @param fields 输出字段集合
     */
    public static void analyzeResponseFields(Type type, List<String> fields) {
        analyzeResponseFields(type, "", Collections.emptyMap(), 0, fields);
    }

    private static Object generateTemplate(Type type, Map<TypeVariable<?>, Type> typeVarMap, int depth) {
        if (type == null || depth > MAX_DEPTH) {
            return null;
        }
        Type resolved = resolveTypeVariable(type, typeVarMap);
        Class<?> rawClass = extractRawClass(resolved);
        if (rawClass == null || rawClass == void.class || rawClass == Void.class) {
            return null;
        }
        if (isMultipartType(rawClass)) {
            return "<binary file>";
        }
        if (rawClass.isEnum()) {
            Object[] constants = rawClass.getEnumConstants();
            return (constants != null && constants.length > 0) ? constants[0].toString() : "ENUM";
        }
        Object simpleVal = resolveSimpleSample(rawClass);
        if (simpleVal != null) {
            return simpleVal;
        }
        if (Collection.class.isAssignableFrom(rawClass)) {
            Type elemType = extractFirstTypeArg(resolved, typeVarMap);
            return elemType != null
                ? Collections.singletonList(generateTemplate(elemType, typeVarMap, depth + 1))
                : Collections.emptyList();
        }
        if (rawClass.isArray()) {
            return Collections.singletonList(generateTemplate(rawClass.getComponentType(), typeVarMap, depth + 1));
        }
        if (Map.class.isAssignableFrom(rawClass)) {
            Map<String, Object> sample = new LinkedHashMap<>();
            Type valType = extractSecondTypeArg(resolved, typeVarMap);
            sample.put("demoKey", valType != null ? generateTemplate(valType, typeVarMap, depth + 1) : "demoValue");
            return sample;
        }

        Map<TypeVariable<?>, Type> nextMap = buildTypeVarMap(resolved, typeVarMap);
        Map<String, Object> objMap = new LinkedHashMap<>();
        for (Field field : collectDeclaredFields(rawClass)) {
            objMap.put(field.getName(), generateTemplate(field.getGenericType(), nextMap, depth + 1));
        }
        return objMap;
    }

    private static void analyzeResponseFields(Type type, String prefix,
                                              Map<TypeVariable<?>, Type> typeVarMap,
                                              int depth, List<String> fields) {
        if (type == null || depth > MAX_DEPTH) {
            return;
        }
        Type resolved = resolveTypeVariable(type, typeVarMap);
        Class<?> clazz = extractRawClass(resolved);
        if (clazz == null || isSimpleLeaf(clazz)) {
            return;
        }
        if (Iterable.class.isAssignableFrom(clazz)) {
            Type elemType = extractFirstTypeArg(resolved, typeVarMap);
            analyzeResponseFields(elemType, prefix, typeVarMap, depth + 1, fields);
            return;
        }
        if (clazz.isArray()) {
            analyzeResponseFields(clazz.getComponentType(), prefix, typeVarMap, depth + 1, fields);
            return;
        }
        if (Map.class.isAssignableFrom(clazz)) {
            Type valType = extractSecondTypeArg(resolved, typeVarMap);
            analyzeResponseFields(valType, prefix, typeVarMap, depth + 1, fields);
            return;
        }

        Map<TypeVariable<?>, Type> nextMap = buildTypeVarMap(resolved, typeVarMap);
        for (Field field : collectDeclaredFields(clazz)) {
            Type fieldType = resolveTypeVariable(field.getGenericType(), nextMap);
            Class<?> fieldRaw = extractRawClass(fieldType);
            String fullName = prefix.isEmpty() ? field.getName() : prefix + "." + field.getName();
            String displayType = formatTypeName(fieldType, nextMap);
            String desc = cleanJavaDocDescription(
                JavaDocReader.getFieldDescription(field.getDeclaringClass(), field.getName()), "-"
            );
            fields.add(fullName + "|" + displayType + "|" + desc);

            if (fieldRaw != null && !isSimpleLeaf(fieldRaw)) {
                analyzeResponseFields(fieldType, fullName, nextMap, depth + 1, fields);
            }
        }
    }

    private static List<Field> collectDeclaredFields(Class<?> clazz) {
        List<Field> list = new ArrayList<>();
        Class<?> curr = clazz;
        while (curr != null && curr != Object.class && !curr.getName().startsWith("java.")) {
            for (Field f : curr.getDeclaredFields()) {
                int mod = f.getModifiers();
                if (!Modifier.isStatic(mod) && !Modifier.isTransient(mod) && !f.isSynthetic()) {
                    list.add(f);
                }
            }
            curr = curr.getSuperclass();
        }
        return list;
    }

    private static Map<TypeVariable<?>, Type> buildTypeVarMap(Type resolved, Map<TypeVariable<?>, Type> parentMap) {
        if (!(resolved instanceof ParameterizedType)) {
            return parentMap;
        }
        ParameterizedType pt = (ParameterizedType) resolved;
        Class<?> raw = extractRawClass(pt.getRawType());
        if (raw == null) {
            return parentMap;
        }
        TypeVariable<?>[] vars = raw.getTypeParameters();
        Type[] args = pt.getActualTypeArguments();
        Map<TypeVariable<?>, Type> map = new HashMap<>(parentMap);
        for (int i = 0; i < Math.min(vars.length, args.length); i++) {
            map.put(vars[i], resolveTypeVariable(args[i], parentMap));
        }
        return map;
    }

    private static Type resolveTypeVariable(Type type, Map<TypeVariable<?>, Type> typeVarMap) {
        if (type instanceof TypeVariable && typeVarMap.containsKey(type)) {
            return typeVarMap.get(type);
        }
        if (type instanceof WildcardType) {
            Type[] upper = ((WildcardType) type).getUpperBounds();
            return upper.length > 0 ? resolveTypeVariable(upper[0], typeVarMap) : Object.class;
        }
        return type;
    }

    private static Class<?> extractRawClass(Type type) {
        if (type instanceof Class) return (Class<?>) type;
        if (type instanceof ParameterizedType) return extractRawClass(((ParameterizedType) type).getRawType());
        return null;
    }

    private static Type extractFirstTypeArg(Type type, Map<TypeVariable<?>, Type> map) {
        if (type instanceof ParameterizedType) {
            Type[] args = ((ParameterizedType) type).getActualTypeArguments();
            if (args.length >= 1) return resolveTypeVariable(args[0], map);
        }
        return null;
    }

    private static Type extractSecondTypeArg(Type type, Map<TypeVariable<?>, Type> map) {
        if (type instanceof ParameterizedType) {
            Type[] args = ((ParameterizedType) type).getActualTypeArguments();
            if (args.length >= 2) return resolveTypeVariable(args[1], map);
        }
        return null;
    }

    private static boolean isSimpleLeaf(Class<?> clazz) {
        return BeanUtils.isSimpleValueType(clazz)
            || clazz.isEnum()
            || clazz == BigDecimal.class
            || clazz == LocalDate.class
            || clazz == LocalDateTime.class
            || clazz == Date.class
            || (clazz.getName().startsWith("java.lang") && !Iterable.class.isAssignableFrom(clazz));
    }

    private static Object resolveSimpleSample(Class<?> rawClass) {
        if (rawClass == String.class) return "示例文本";
        if (rawClass == Integer.class || rawClass == int.class) return 1;
        if (rawClass == Long.class || rawClass == long.class) return 1L;
        if (rawClass == Double.class || rawClass == double.class || rawClass == Float.class || rawClass == float.class) return 1.0;
        if (rawClass == Boolean.class || rawClass == boolean.class) return true;
        if (rawClass == BigDecimal.class) return new BigDecimal("99.99");
        if (rawClass == LocalDate.class) return "2026-01-01";
        if (rawClass == LocalDateTime.class || rawClass == Date.class) return "2026-01-01T12:00:00";
        if (BeanUtils.isSimpleValueType(rawClass) || rawClass.getName().startsWith("java.lang")) return "示例值";
        return null;
    }

    private static String formatTypeName(Type type, Map<TypeVariable<?>, Type> map) {
        Type resolved = resolveTypeVariable(type, map);
        if (resolved instanceof Class) return ((Class<?>) resolved).getSimpleName();
        if (resolved instanceof ParameterizedType) {
            ParameterizedType pt = (ParameterizedType) resolved;
            Class<?> raw = extractRawClass(pt.getRawType());
            StringBuilder sb = new StringBuilder(raw != null ? raw.getSimpleName() : "Object").append("<");
            Type[] args = pt.getActualTypeArguments();
            for (int i = 0; i < args.length; i++) {
                if (i > 0) sb.append(", ");
                sb.append(formatTypeName(args[i], map));
            }
            return sb.append(">").toString();
        }
        return resolved != null ? resolved.getTypeName() : "Object";
    }
}
