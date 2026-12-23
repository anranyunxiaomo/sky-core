package com.sky.core.util;

import org.springframework.beans.BeanUtils;
import org.springframework.web.multipart.MultipartFile;

import java.lang.annotation.Annotation;
import java.lang.reflect.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

import static com.sky.core.util.StringUtils.cleanJavaDocDescription;
import static com.sky.core.util.StringUtils.formatParameterDetail;

/**
 * 泛型类型解析工具类
 * <p>
 * 支持深层嵌套泛型（如 {@code Result<Page<List<OrderVO>>>}、继承父类泛型实参）、
 * 请求体与响应体中的 {@code List<Object>} 子对象递归展开，并内置路径环检测防循环引用死循环。
 * </p>
 */
public class GenericTypeResolverUtils {

    private static final int MAX_DEPTH = 8;
    private static final int MAX_FIELDS = 200;
    private static final int MAX_TEMPLATE_NODES = 120;
    private static final String[] FRAMEWORK_PREFIXES = {
        "javax.servlet.", "jakarta.servlet.", "org.springframework.", "java.security.",
        "java.io.", "java.nio.", "java.util.concurrent.", "java.lang.reflect.",
        "sun.", "com.sun.", "jdk.", "org.apache.", "org.hibernate.", "org.mybatis.", "io.netty.", "reactor."
    };

    /**
     * 判断参数类型是否为文件上传类型
     */
    public static boolean isMultipartType(Class<?> clazz) {
        if (clazz == null) return false;
        if (MultipartFile.class.isAssignableFrom(clazz)) return true;
        return clazz.isArray() && MultipartFile.class.isAssignableFrom(clazz.getComponentType());
    }

    /**
     * 判断是否为 Spring/Servlet 等框架内置参数（非业务 DTO，不展开为 Query 参数）
     */
    public static boolean isFrameworkType(Class<?> clazz) {
        if (clazz == null) return true;
        String name = clazz.getName();
        for (String prefix : FRAMEWORK_PREFIXES) {
            if (name.startsWith(prefix)) return true;
        }
        return false;
    }

    /**
     * 生成支持泛型实参展开的 JSON 示例对象
     */
    public static Object generateTemplate(Type type) {
        return generateTemplate(type, Collections.emptyMap(), 0, new HashSet<>(), new int[]{MAX_TEMPLATE_NODES});
    }

    /**
     * 递归分析响应字段明细（格式：name|type|description）
     */
    public static void analyzeResponseFields(Type type, List<String> fields) {
        analyzeFields(type, "", Collections.emptyMap(), 0, new HashSet<>(), false, null, fields);
    }

    /**
     * 递归分析请求对象或 List<DTO> 字段明细（格式：name|type|location|desc|required）
     */
    public static void analyzeRequestFields(Type type, String location, List<String> detailedParams) {
        analyzeFields(type, "", Collections.emptyMap(), 0, new HashSet<>(), true, location, detailedParams);
    }

    /**
     * 格式化包含泛型实参的类型展示名（如 {@code List<OrderItemVO>}）
     */
    public static String formatTypeName(Type type) {
        return formatTypeName(type, Collections.emptyMap());
    }

    private static Object generateTemplate(Type type, Map<TypeVariable<?>, Type> typeVarMap,
                                           int depth, Set<Class<?>> visiting, int[] budget) {
        if (type == null || depth > MAX_DEPTH || budget[0] <= 0) return null;
        budget[0]--;
        Type resolved = resolveTypeVariable(type, typeVarMap);
        Class<?> rawClass = extractRawClass(resolved);
        if (rawClass == null || rawClass == void.class || rawClass == Void.class) return null;
        if (isMultipartType(rawClass)) return "<binary file>";
        if (rawClass.isEnum()) {
            Object[] constants = rawClass.getEnumConstants();
            return (constants != null && constants.length > 0) ? constants[0].toString() : "ENUM";
        }
        Object simpleVal = resolveSimpleSample(rawClass);
        if (simpleVal != null) return simpleVal;
        if (Collection.class.isAssignableFrom(rawClass)) {
            Type elemType = extractTypeArg(resolved, typeVarMap, 0);
            return elemType != null
                ? Collections.singletonList(generateTemplate(elemType, typeVarMap, depth, visiting, budget))
                : Collections.emptyList();
        }
        if (rawClass.isArray()) {
            return Collections.singletonList(generateTemplate(rawClass.getComponentType(), typeVarMap, depth, visiting, budget));
        }
        if (Map.class.isAssignableFrom(rawClass)) {
            Map<String, Object> sample = new LinkedHashMap<>();
            Type valType = extractTypeArg(resolved, typeVarMap, 1);
            boolean genericObj = (valType == null || valType == Object.class);
            sample.put("demoKey", genericObj ? "demoValue" : generateTemplate(valType, typeVarMap, depth, visiting, budget));
            return sample;
        }
        if (rawClass == Object.class || isFrameworkType(rawClass) || !visiting.add(rawClass)) {
            if (isHttpEntityWrapper(rawClass)) {
                Type bodyType = extractTypeArg(resolved, typeVarMap, 0);
                return bodyType != null ? generateTemplate(bodyType, typeVarMap, depth, visiting, budget) : Collections.emptyMap();
            }
            return Collections.emptyMap();
        }
        try {
            Map<TypeVariable<?>, Type> nextMap = buildTypeVarMap(resolved, typeVarMap);
            Map<String, Object> objMap = new LinkedHashMap<>();
            for (Field field : collectDeclaredFields(rawClass)) {
                if (budget[0] <= 0) break;
                objMap.put(field.getName(), generateTemplate(field.getGenericType(), nextMap, depth + 1, visiting, budget));
            }
            return objMap;
        } finally {
            visiting.remove(rawClass);
        }
    }

    private static void analyzeFields(Type type, String prefix, Map<TypeVariable<?>, Type> typeVarMap,
                                      int depth, Set<Class<?>> visiting, boolean isRequest,
                                      String location, List<String> output) {
        if (type == null || depth > MAX_DEPTH || output.size() >= MAX_FIELDS) return;
        Type resolved = resolveTypeVariable(type, typeVarMap);
        Class<?> clazz = extractRawClass(resolved);
        if (clazz == null || isSimpleLeaf(clazz)) return;
        // 剥离集合/数组/Map/Optional 外壳时不消耗嵌套深度，确保深层 List<DTO> 检索到底
        if (Iterable.class.isAssignableFrom(clazz) || Optional.class.isAssignableFrom(clazz)) {
            analyzeFields(extractTypeArg(resolved, typeVarMap, 0), prefix, typeVarMap, depth, visiting, isRequest, location, output);
            return;
        }
        if (clazz.isArray()) {
            analyzeFields(clazz.getComponentType(), prefix, typeVarMap, depth, visiting, isRequest, location, output);
            return;
        }
        if (Map.class.isAssignableFrom(clazz)) {
            analyzeFields(extractTypeArg(resolved, typeVarMap, 1), prefix, typeVarMap, depth, visiting, isRequest, location, output);
            return;
        }
        if (clazz == Object.class || isFrameworkType(clazz) || !visiting.add(clazz)) {
            if (isHttpEntityWrapper(clazz)) {
                analyzeFields(extractTypeArg(resolved, typeVarMap, 0), prefix, typeVarMap, depth, visiting, isRequest, location, output);
            }
            return;
        }
        try {
            Map<TypeVariable<?>, Type> nextMap = buildTypeVarMap(resolved, typeVarMap);
            for (Field field : collectDeclaredFields(clazz)) {
                if (output.size() >= MAX_FIELDS) break;
                Type fieldType = resolveTypeVariable(field.getGenericType(), nextMap);
                Class<?> fieldRaw = extractRawClass(fieldType);
                String fullName = prefix.isEmpty() ? field.getName() : prefix + "." + field.getName();
                String displayType = formatTypeName(fieldType, nextMap);
                String desc = cleanJavaDocDescription(
                    JavaDocReader.getFieldDescription(field.getDeclaringClass(), field.getName()), "-"
                );
                if (isRequest) {
                    output.add(formatParameterDetail(fullName, displayType, location, desc, isFieldRequired(field), ""));
                } else {
                    output.add(fullName + "|" + displayType + "|" + desc);
                }
                if (fieldRaw != null && !isSimpleLeaf(fieldRaw)) {
                    analyzeFields(fieldType, fullName, nextMap, depth + 1, visiting, isRequest, location, output);
                }
            }
        } finally {
            visiting.remove(clazz);
        }
    }

    private static boolean isHttpEntityWrapper(Class<?> clazz) {
        if (clazz == null) return false;
        String name = clazz.getName();
        return "org.springframework.http.ResponseEntity".equals(name)
            || "org.springframework.http.HttpEntity".equals(name);
    }

    private static boolean isFieldRequired(Field field) {
        for (Annotation ann : field.getAnnotations()) {
            String simple = ann.annotationType().getSimpleName();
            if ("NotNull".equals(simple) || "NotBlank".equals(simple) || "NotEmpty".equals(simple)) return true;
        }
        return false;
    }

    private static List<Field> collectDeclaredFields(Class<?> clazz) {
        List<Field> list = new ArrayList<>();
        Class<?> curr = clazz;
        while (curr != null && curr != Object.class && !curr.getName().startsWith("java.")) {
            for (Field f : curr.getDeclaredFields()) {
                int mod = f.getModifiers();
                if (!Modifier.isStatic(mod) && !Modifier.isTransient(mod) && !f.isSynthetic() && !f.getName().contains("$")) {
                    list.add(f);
                }
            }
            curr = curr.getSuperclass();
        }
        return list;
    }

    /**
     * 收集当前类及其父类继承链上的全部泛型实参映射（解决 BasePage<T> 中 List<T> 无法展开的问题）
     */
    private static Map<TypeVariable<?>, Type> buildTypeVarMap(Type resolved, Map<TypeVariable<?>, Type> parentMap) {
        Map<TypeVariable<?>, Type> map = new HashMap<>(parentMap);
        Type current = resolved;
        while (current != null) {
            Class<?> raw = extractRawClass(current);
            if (raw == null || raw == Object.class) break;
            if (current instanceof ParameterizedType) {
                ParameterizedType pt = (ParameterizedType) current;
                TypeVariable<?>[] vars = raw.getTypeParameters();
                Type[] args = pt.getActualTypeArguments();
                for (int i = 0; i < Math.min(vars.length, args.length); i++) {
                    map.put(vars[i], resolveTypeVariable(args[i], map));
                }
            }
            current = raw.getGenericSuperclass();
        }
        return map;
    }

    private static Type resolveTypeVariable(Type type, Map<TypeVariable<?>, Type> typeVarMap) {
        if (type instanceof TypeVariable && typeVarMap.containsKey(type)) {
            return resolveTypeVariable(typeVarMap.get(type), typeVarMap);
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
        if (type instanceof GenericArrayType) return Object[].class;
        return null;
    }

    private static Type extractTypeArg(Type type, Map<TypeVariable<?>, Type> map, int index) {
        if (type instanceof ParameterizedType) {
            Type[] args = ((ParameterizedType) type).getActualTypeArguments();
            if (args.length > index) return resolveTypeVariable(args[index], map);
        }
        return null;
    }

    private static boolean isSimpleLeaf(Class<?> clazz) {
        return BeanUtils.isSimpleValueType(clazz) || clazz.isEnum() || clazz == BigDecimal.class
            || clazz == LocalDate.class || clazz == LocalDateTime.class || clazz == Date.class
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
        if (BeanUtils.isSimpleValueType(rawClass) || (rawClass.getName().startsWith("java.lang") && rawClass != Object.class)) return "示例值";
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
        if (resolved instanceof GenericArrayType) {
            return formatTypeName(((GenericArrayType) resolved).getGenericComponentType(), map) + "[]";
        }
        return resolved != null ? resolved.getTypeName() : "Object";
    }
}
