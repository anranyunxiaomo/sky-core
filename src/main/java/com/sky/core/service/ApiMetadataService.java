package com.sky.core.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sky.core.config.SkyCorePaths;
import com.sky.core.controller.ApiDashboardController;
import com.sky.core.controller.SwaggerCompatController;
import com.sky.core.util.GenericTypeResolverUtils;
import com.sky.core.util.JavaDocReader;
import com.sky.core.util.MethodParameterParser;
import com.sky.core.util.SpringCompatUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.core.DefaultParameterNameDiscoverer;
import org.springframework.core.ParameterNameDiscoverer;
import org.springframework.stereotype.Service;
import org.springframework.util.ClassUtils;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.condition.RequestMethodsRequestCondition;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.lang.reflect.Type;
import java.util.*;

import static com.sky.core.util.StringUtils.getOrDefault;

/**
 * API 元数据采集与缓存服务（懒加载）
 * <p>
 * 标记为 {@code @Lazy}，确保宿主应用启动阶段零反射、零扫描、零 I/O 开销；
 * 仅在首次访问文档接口时按需采集并缓存，生产环境通过双重检查锁防止并发重复扫描。
 * </p>
 */
@Service("skyCoreApiMetadataService")
@Lazy
public class ApiMetadataService implements DisposableBean {

    private static final Logger log = LoggerFactory.getLogger(ApiMetadataService.class);
    private static final Set<String> DASHBOARD_PATHS = SkyCorePaths.INTERNAL_EXACT_PATHS;

    @Value("${spring.profiles.active:prod}")
    private String activeProfile;

    @Autowired(required = false)
    private Map<String, RequestMappingHandlerMapping> handlerMappings;

    @Autowired
    private ObjectProvider<ObjectMapper> objectMapperProvider;

    private volatile Map<String, Object> cachedMetadata;
    private volatile ObjectMapper fallbackMapper;
    private volatile ParameterNameDiscoverer parameterNameDiscoverer;

    /**
     * 获取全量接口元数据（按需构建并缓存）
     *
     * @param baseUrl 当前请求的上下文前缀
     * @return 元数据响应 Map
     */
    public Map<String, Object> getMetadata(String baseUrl) {
        String safeBaseUrl = baseUrl == null ? "" : baseUrl;
        if (isDevelopment()) {
            return buildMetadata(safeBaseUrl);
        }
        Map<String, Object> snapshot = cachedMetadata;
        if (snapshot == null) {
            synchronized (this) {
                snapshot = cachedMetadata;
                if (snapshot == null) {
                    snapshot = buildMetadata("");
                    cachedMetadata = snapshot;
                }
            }
        }
        return withBaseUrl(snapshot, safeBaseUrl);
    }

    /**
     * 按路径精准查找单接口元数据（复用采集结果，供导出 Markdown 使用）
     *
     * @param url     目标 URL 或原始路径
     * @param baseUrl 当前请求的上下文前缀
     * @return 匹配的接口元数据，未找到返回 null
     */
    @SuppressWarnings("unchecked")
    public Map<String, String> findEndpointByUrl(String url, String baseUrl) {
        if (url == null || url.trim().isEmpty()) {
            return null;
        }
        String safeBaseUrl = baseUrl == null ? "" : baseUrl;
        String matchUrl = url.startsWith("http") ? url : (safeBaseUrl + (url.startsWith("/") ? url : "/" + url));
        Map<String, Object> meta = getMetadata(safeBaseUrl);
        Map<String, List<Map<String, String>>> groups = (Map<String, List<Map<String, String>>>) meta.get("controllerGroups");
        if (groups == null) {
            return null;
        }
        for (List<Map<String, String>> list : groups.values()) {
            for (Map<String, String> ep : list) {
                String epUrl = ep.get("url");
                String epPath = ep.get("path");
                if (matchUrl.equals(epUrl) || url.equals(epPath) || url.equals(epUrl)) {
                    return ep;
                }
            }
        }
        return null;
    }

    /**
     * 清除元数据与 JavaDoc 源码缓存
     */
    public void clearCache() {
        cachedMetadata = null;
        JavaDocReader.clearCache();
    }

    @Override
    public void destroy() {
        clearCache();
        fallbackMapper = null;
        parameterNameDiscoverer = null;
    }

    private boolean isDevelopment() {
        return com.sky.core.util.StringUtils.isDevelopmentProfile(activeProfile);
    }

    /**
     * 兼容 Actuator / Spring Data REST 等多 HandlerMapping 场景，优先选取标准主映射器
     */
    private RequestMappingHandlerMapping resolvePrimaryHandlerMapping() {
        if (handlerMappings == null || handlerMappings.isEmpty()) {
            return null;
        }
        RequestMappingHandlerMapping primary = handlerMappings.get("requestMappingHandlerMapping");
        return primary != null ? primary : handlerMappings.values().iterator().next();
    }

    private ObjectMapper resolveObjectMapper() {
        ObjectMapper shared = objectMapperProvider.getIfAvailable();
        if (shared != null) {
            return shared;
        }
        if (fallbackMapper == null) {
            synchronized (this) {
                if (fallbackMapper == null) {
                    fallbackMapper = new ObjectMapper();
                }
            }
        }
        return fallbackMapper;
    }

    private ParameterNameDiscoverer resolveParameterNameDiscoverer() {
        if (parameterNameDiscoverer == null) {
            synchronized (this) {
                if (parameterNameDiscoverer == null) {
                    parameterNameDiscoverer = new DefaultParameterNameDiscoverer();
                }
            }
        }
        return parameterNameDiscoverer;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> withBaseUrl(Map<String, Object> cached, String baseUrl) {
        Map<String, Object> result = new HashMap<>(cached);
        result.put("baseUrl", baseUrl);
        if (baseUrl.isEmpty()) {
            return result;
        }
        Map<String, List<Map<String, String>>> groups = (Map<String, List<Map<String, String>>>) cached.get("controllerGroups");
        Map<String, List<Map<String, String>>> copyGroups = new TreeMap<>();
        if (groups != null) {
            for (Map.Entry<String, List<Map<String, String>>> entry : groups.entrySet()) {
                List<Map<String, String>> endpoints = new ArrayList<>(entry.getValue().size());
                for (Map<String, String> ep : entry.getValue()) {
                    Map<String, String> copy = new HashMap<>(ep);
                    copy.put("url", baseUrl + copy.getOrDefault("path", ""));
                    endpoints.add(copy);
                }
                copyGroups.put(entry.getKey(), endpoints);
            }
        }
        result.put("controllerGroups", copyGroups);
        return result;
    }

    private Map<String, Object> buildMetadata(String baseUrl) {
        Map<String, Object> meta = new HashMap<>();
        meta.put("baseUrl", baseUrl);
        Map<String, List<Map<String, String>>> controllerGroups = new TreeMap<>();
        ObjectMapper mapper = resolveObjectMapper();
        ParameterNameDiscoverer discoverer = resolveParameterNameDiscoverer();

        RequestMappingHandlerMapping primaryMapping = resolvePrimaryHandlerMapping();
        if (primaryMapping == null) {
            meta.put("controllerGroups", controllerGroups);
            return meta;
        }
        for (Map.Entry<RequestMappingInfo, HandlerMethod> entry : primaryMapping.getHandlerMethods().entrySet()) {
            try {
                HandlerMethod handlerMethod = entry.getValue();
                Class<?> beanType = ClassUtils.getUserClass(handlerMethod.getBeanType());
                if (beanType.equals(ApiDashboardController.class) || beanType.equals(SwaggerCompatController.class)) {
                    continue;
                }
                Set<String> patterns = SpringCompatUtils.getActivePatterns(entry.getKey());
                RequestMethodsRequestCondition methodsCondition = entry.getKey().getMethodsCondition();
                Set<RequestMethod> methods = (methodsCondition != null) ? methodsCondition.getMethods() : Collections.emptySet();

                MethodParameterParser.ParameterInfo paramInfo = MethodParameterParser.parse(handlerMethod, discoverer, mapper);
                String paramType = paramInfo.isMultipart ? "MULTIPART" : (paramInfo.isJson ? "JSON" : "FORM");
                String responseBodyTemplate = buildResponseTemplate(handlerMethod, mapper);
                String returnTypeSimpleName = handlerMethod.getReturnType().getParameterType().getSimpleName();
                String responseFieldsDetailed = buildResponseFields(handlerMethod);
                String controllerSimpleName = beanType.getSimpleName();
                String displayGroupName = getOrDefault(JavaDocReader.getClassDescription(beanType), controllerSimpleName);
                String methodDoc = getOrDefault(JavaDocReader.getMethodDescription(beanType, handlerMethod.getMethod()), "");

                for (String pattern : patterns) {
                    if (DASHBOARD_PATHS.contains(pattern)) {
                        continue;
                    }
                    Map<String, String> endpoint = new HashMap<>();
                    endpoint.put("url", baseUrl + pattern);
                    endpoint.put("path", pattern);
                    endpoint.put("method", methods.isEmpty() ? "ALL" : methods.toString());
                    endpoint.put("bean", controllerSimpleName);
                    endpoint.put("function", handlerMethod.getMethod().getName());
                    endpoint.put("paramType", paramType);
                    endpoint.put("params", String.join(",", paramInfo.paramNames));
                    endpoint.put("requestParamsDetailed", String.join("||", paramInfo.detailedParams));
                    endpoint.put("bodyTemplate", paramInfo.bodyTemplate);
                    endpoint.put("responseBodyTemplate", responseBodyTemplate);
                    endpoint.put("returnType", returnTypeSimpleName);
                    endpoint.put("responseFieldsDetailed", responseFieldsDetailed);
                    endpoint.put("description", methodDoc);
                    controllerGroups.computeIfAbsent(displayGroupName, k -> new ArrayList<>()).add(endpoint);
                }
            } catch (Throwable ex) {
                log.debug("跳过异常接口元数据解析: {}", entry.getValue(), ex);
            }
        }
        controllerGroups.forEach((k, v) -> v.sort(Comparator.comparing(m -> m.get("url"))));
        meta.put("controllerGroups", controllerGroups);
        return meta;
    }

    private String buildResponseTemplate(HandlerMethod handlerMethod, ObjectMapper mapper) {
        try {
            Class<?> returnType = handlerMethod.getReturnType().getParameterType();
            if (returnType == void.class || returnType == Void.class) {
                return "";
            }
            Object template = GenericTypeResolverUtils.generateTemplate(handlerMethod.getReturnType().getGenericParameterType());
            return template != null ? mapper.writerWithDefaultPrettyPrinter().writeValueAsString(template) : "";
        } catch (Exception e) {
            return "{}";
        }
    }

    private String buildResponseFields(HandlerMethod handlerMethod) {
        List<String> validResponseFields = new ArrayList<>();
        try {
            Type returnType = handlerMethod.getReturnType().getGenericParameterType();
            if (returnType != void.class && returnType != Void.class) {
                GenericTypeResolverUtils.analyzeResponseFields(returnType, validResponseFields);
            }
        } catch (Exception ex) {
            log.debug("响应字段解析降级: {}", handlerMethod, ex);
        }
        return String.join("||", validResponseFields);
    }
}
