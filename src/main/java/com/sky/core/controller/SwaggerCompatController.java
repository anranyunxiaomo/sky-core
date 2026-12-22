package com.sky.core.controller;

import com.sky.core.util.SwaggerSpecBuilder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.util.*;

/**
 * Swagger 2.0 协议兼容控制器
 * <p>
 * 零外部依赖提供 Springfox Swagger 2.0 标准端点（/v2/api-docs、/swagger-resources、/swagger-ui.html），
 * 复用当前应用的 RequestMapping 扫描与 JavaDoc 注释解析能力，供外部平台直接抓取接口与模块元数据。
 * 可通过 {@code sky.core.swagger.enabled=false} 关闭以避免与宿主 Swagger 路由冲突。
 * </p>
 */
@Controller
@ConditionalOnExpression("${sky.core.enabled:true} and ${sky.core.swagger.enabled:true}")
public class SwaggerCompatController {

    /** 需从业务接口扫描中排除的 Swagger 兼容端点集合 */
    public static final Set<String> SWAGGER_COMPAT_PATHS = Collections.unmodifiableSet(
        new HashSet<>(Arrays.asList(
            "/v2/api-docs",
            "/v3/api-docs",
            "/swagger-ui.html",
            "/swagger-resources",
            "/swagger-resources/configuration/ui",
            "/swagger-resources/configuration/security"
        ))
    );

    private volatile Map<String, Object> cachedApiDocs = null;

    @Value("${spring.profiles.active:prod}")
    private String activeProfile;

    @Value("${spring.application.name:Sky Core API}")
    private String applicationName;

    @Value("${server.servlet.context-path:/}")
    private String contextPath;

    @Autowired
    private RequestMappingHandlerMapping requestMappingHandlerMapping;

    private final SwaggerSpecBuilder specBuilder = new SwaggerSpecBuilder();

    /**
     * 清除 Swagger 文档缓存（供外部刷新缓存时联动调用）
     */
    public void clearCache() {
        cachedApiDocs = null;
    }

    /**
     * 提供 Springfox 标准资源发现端点
     *
     * @return 分组资源列表
     */
    @GetMapping(value = "/swagger-resources", produces = "application/json;charset=UTF-8")
    @ResponseBody
    public List<Map<String, String>> swaggerResources() {
        Map<String, String> resource = new LinkedHashMap<>();
        resource.put("name", "default");
        resource.put("url", "/v2/api-docs");
        resource.put("swaggerVersion", "2.0");
        resource.put("location", "/v2/api-docs");
        return Collections.singletonList(resource);
    }

    /**
     * 提供 Springfox UI 与安全配置兜底端点，避免外部平台探活返回 404
     *
     * @return 空配置对象
     */
    @GetMapping(
        value = {"/swagger-resources/configuration/ui", "/swagger-resources/configuration/security"},
        produces = "application/json;charset=UTF-8"
    )
    @ResponseBody
    public Map<String, Object> swaggerConfig() {
        return Collections.emptyMap();
    }

    /**
     * 输出标准 Swagger 2.0 JSON 接口描述数据
     *
     * @return Swagger 2.0 规范文档结构
     */
    @GetMapping(value = {"/v2/api-docs", "/v3/api-docs"}, produces = "application/json;charset=UTF-8")
    @ResponseBody
    public Map<String, Object> apiDocs() {
        boolean isDev = "dev".equalsIgnoreCase(activeProfile) || "development".equalsIgnoreCase(activeProfile);
        if (isDev || cachedApiDocs == null) {
            Map<String, Object> docs = specBuilder.build(
                requestMappingHandlerMapping.getHandlerMethods(),
                applicationName,
                resolveBasePath()
            );
            if (!isDev) {
                cachedApiDocs = docs;
            }
            return docs;
        }
        return new LinkedHashMap<>(cachedApiDocs);
    }

    private String resolveBasePath() {
        return (contextPath == null || contextPath.isEmpty()) ? "/" : contextPath;
    }
}
