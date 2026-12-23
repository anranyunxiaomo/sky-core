package com.sky.core.util;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.BeanUtils;
import org.springframework.core.MethodParameter;
import org.springframework.core.ParameterNameDiscoverer;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.HandlerMethod;

import java.lang.reflect.Type;
import java.util.ArrayList;
import java.util.List;

import static com.sky.core.util.StringUtils.cleanJavaDocDescription;
import static com.sky.core.util.StringUtils.formatParameterDetail;
import static com.sky.core.util.StringUtils.getOrDefault;

/**
 * 控制器方法参数解析工具
 * <p>
 * 无状态工具类，负责提取 @RequestBody、@RequestParam、@PathVariable、@RequestHeader、
 * MultipartFile 及业务 Query POJO 的参数元数据与 JSON 请求体模板。
 * </p>
 */
public final class MethodParameterParser {

    private MethodParameterParser() {}

    /**
     * 解析结果载体
     */
    public static class ParameterInfo {
        public final List<String> paramNames = new ArrayList<>();
        public final List<String> detailedParams = new ArrayList<>();
        public String bodyTemplate = "";
        public boolean isJson = false;
        public boolean isMultipart = false;
    }

    /**
     * 解析 Spring MVC HandlerMethod 的全部参数信息
     *
     * @param handlerMethod Spring MVC 处理器方法
     * @param discoverer    参数名发现器
     * @param objectMapper  JSON 序列化器
     * @return 解析后的参数信息
     */
    public static ParameterInfo parse(HandlerMethod handlerMethod,
                                      ParameterNameDiscoverer discoverer,
                                      ObjectMapper objectMapper) {
        ParameterInfo info = new ParameterInfo();
        for (MethodParameter originalParam : handlerMethod.getMethodParameters()) {
            // 拷贝副本后再初始化参数名发现器，避免原地修改宿主 Spring MVC 内部 MethodParameter 状态
            MethodParameter param = originalParam.clone();
            param.initParameterNameDiscovery(discoverer);
            String pName = param.getParameterName();
            Class<?> rawType = param.getParameterType();
            String pType = rawType.getSimpleName();
            String pDesc = cleanJavaDocDescription(
                JavaDocReader.getParamDescription(handlerMethod.getBeanType(), handlerMethod.getMethod(), pName), "无描述"
            );

            if (GenericTypeResolverUtils.isMultipartType(rawType)) {
                info.isMultipart = true;
                String name = getOrDefault(pName, "file");
                info.paramNames.add("FILE:" + name);
                info.detailedParams.add(formatParameterDetail(name, pType, "File", pDesc, true, ""));
            } else if (param.hasParameterAnnotation(RequestBody.class)) {
                RequestBody rb = param.getParameterAnnotation(RequestBody.class);
                boolean req = rb == null || rb.required();
                info.isJson = true;
                if (BeanUtils.isSimpleValueType(rawType) || rawType.getName().startsWith("java.lang")) {
                    info.paramNames.add("BODY:" + pType);
                    info.detailedParams.add(formatParameterDetail("Body", pType, "Body", "请求体", req, ""));
                } else {
                    parseComplexBody(param.getGenericParameterType(), req, info, objectMapper);
                }
            } else if (param.hasParameterAnnotation(RequestParam.class)) {
                RequestParam rp = param.getParameterAnnotation(RequestParam.class);
                String name = getOrDefault(rp.name(), getOrDefault(rp.value(), pName));
                if (name != null) {
                    boolean hasDefault = !ValueConstants.DEFAULT_NONE.equals(rp.defaultValue());
                    info.paramNames.add(name);
                    info.detailedParams.add(formatParameterDetail(name, pType, "Query", pDesc, rp.required() && !hasDefault, hasDefault ? rp.defaultValue() : ""));
                }
            } else if (param.hasParameterAnnotation(PathVariable.class)) {
                PathVariable pv = param.getParameterAnnotation(PathVariable.class);
                String name = getOrDefault(pv.name(), getOrDefault(pv.value(), pName));
                if (name != null) {
                    info.paramNames.add("PATH:" + name);
                    info.detailedParams.add(formatParameterDetail(name, pType, "Path", pDesc, pv.required(), ""));
                }
            } else if (param.hasParameterAnnotation(RequestHeader.class)) {
                RequestHeader rh = param.getParameterAnnotation(RequestHeader.class);
                String name = getOrDefault(rh.name(), getOrDefault(rh.value(), pName));
                if (name != null) {
                    boolean hasDefault = !ValueConstants.DEFAULT_NONE.equals(rh.defaultValue());
                    info.detailedParams.add(formatParameterDetail(name, pType, "Header", pDesc, rh.required() && !hasDefault, hasDefault ? rh.defaultValue() : ""));
                }
            } else if (BeanUtils.isSimpleValueType(rawType) || rawType.getName().startsWith("java.lang")) {
                if (pName != null) {
                    info.detailedParams.add(formatParameterDetail(pName, pType, "Query", pDesc, false, ""));
                }
            } else if (!GenericTypeResolverUtils.isFrameworkType(rawType)) {
                GenericTypeResolverUtils.analyzeRequestFields(param.getGenericParameterType(), "Query", info.detailedParams);
            }
        }
        return info;
    }

    private static void parseComplexBody(Type genericType, boolean req, ParameterInfo info, ObjectMapper objectMapper) {
        try {
            Object template = GenericTypeResolverUtils.generateTemplate(genericType);
            info.bodyTemplate = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(template);
            List<String> expanded = new ArrayList<>();
            GenericTypeResolverUtils.analyzeRequestFields(genericType, "Body", expanded);
            if (!expanded.isEmpty()) {
                info.detailedParams.addAll(expanded);
            } else {
                String bodyTypeName = GenericTypeResolverUtils.formatTypeName(genericType);
                info.detailedParams.add(formatParameterDetail("Body", bodyTypeName, "Body", "JSON 结构体", req, ""));
            }
        } catch (Exception e) {
            info.paramNames.add("BODY:ComplexType");
        }
    }
}
