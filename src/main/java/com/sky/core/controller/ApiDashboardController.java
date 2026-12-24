package com.sky.core.controller;

import com.sky.core.service.ApiMetadataService;
import com.sky.core.service.MarkdownExportService;
import com.sky.core.service.SkyConfigStoreService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.util.StreamUtils;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.context.request.WebRequest;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * API 仪表盘路由控制器（零外部依赖、零 Servlet API 耦合轻壳层）
 * <p>
 * 1. 不依赖 Thymeleaf 与 javax/jakarta.servlet，平滑兼容 Spring Boot 2.x 与 3.x；
 * 2. HTML 模板位于专属目录 {@code META-INF/sky-core/dashboard.html}，首次访问懒加载；
 * 3. 下游数据与导出服务全部 {@code @Lazy} 注入，启动阶段零反射、零扫描、零 I/O。
 * </p>
 */
@Controller("skyCoreApiDashboardController")
@ConditionalOnProperty(prefix = "sky.core", name = "enabled", havingValue = "true", matchIfMissing = true)
public class ApiDashboardController {

    private static final String TEMPLATE_PATH = "META-INF/sky-core/dashboard.html";

    /**
     * 懒加载仪表盘 HTML 模板（仅首次打开页面时读取一次）
     */
    private static class DashboardHtmlHolder {
        private static final String RAW_HTML = loadTemplate();

        private static String loadTemplate() {
            ClassPathResource resource = new ClassPathResource(TEMPLATE_PATH);
            try (InputStream in = resource.getInputStream()) {
                return StreamUtils.copyToString(in, StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "<!DOCTYPE html><html><body><h3>Sky Core 模板加载失败</h3></body></html>";
            }
        }
    }

    @Autowired
    private ObjectProvider<ApiMetadataService> metadataServiceProvider;

    @Autowired
    private ObjectProvider<MarkdownExportService> markdownExportServiceProvider;

    @Autowired
    private ObjectProvider<SwaggerCompatController> swaggerCompatProvider;

    @Autowired
    private ObjectProvider<SkyConfigStoreService> configStoreServiceProvider;

    /**
     * 渲染仪表盘主页（纯 HTML 零模板引擎依赖）
     */
    @GetMapping(value = "/api-dashboard", produces = "text/html;charset=UTF-8")
    @ResponseBody
    public String dashboard(WebRequest request) {
        return renderDashboardHtml(getBaseUrl(request));
    }

    /**
     * 按上下文路径渲染仪表盘 HTML（供 Swagger 兼容端点复用）
     */
    public String renderDashboardHtml(String contextPath) {
        String safeBase = escapeJs(contextPath == null ? "" : contextPath);
        String safeCtx = safeBase.isEmpty() ? "/" : (safeBase.endsWith("/") ? safeBase : safeBase + "/");
        return DashboardHtmlHolder.RAW_HTML
            .replace("__SKY_CTX__", safeCtx)
            .replace("__SKY_BASE_URL__", safeBase);
    }

    /**
     * 获取仪表盘元数据（按需扫描并缓存）
     */
    @GetMapping({"/api-dashboard/meta", "/swagger-resources/sky-meta"})
    @ResponseBody
    public Map<String, Object> dashboardMeta(WebRequest request) {
        Map<String, Object> meta = new HashMap<>(metadataServiceProvider.getObject().getMetadata(getBaseUrl(request)));
        SkyConfigStoreService store = configStoreServiceProvider.getIfAvailable();
        if (store != null) {
            meta.put("serverConfig", store.loadConfig());
        }
        return meta;
    }

    /**
     * 读取服务端持久化的环境组与远程服务配置
     */
    @GetMapping({"/api-dashboard/config", "/swagger-resources/sky-config"})
    @ResponseBody
    public Map<String, Object> getServerConfig() {
        SkyConfigStoreService store = configStoreServiceProvider.getIfAvailable();
        return store != null ? store.loadConfig() : new HashMap<>();
    }

    /**
     * 保存环境组与远程服务配置至服务端本地文件
     */
    @PostMapping({"/api-dashboard/config", "/swagger-resources/sky-config"})
    @ResponseBody
    public Map<String, Object> saveServerConfig(@RequestBody Map<String, Object> payload) {
        SkyConfigStoreService store = configStoreServiceProvider.getIfAvailable();
        boolean ok = store != null && store.saveConfig(payload);
        Map<String, Object> result = new HashMap<>();
        result.put("status", ok ? "success" : "skipped");
        return result;
    }

    /**
     * 手动刷新元数据、Swagger 与 JavaDoc 缓存
     */
    @GetMapping({"/api-dashboard/refresh-cache", "/swagger-resources/sky-refresh"})
    @ResponseBody
    public Map<String, String> refreshCache() {
        ApiMetadataService metadataService = metadataServiceProvider.getIfAvailable();
        if (metadataService != null) {
            metadataService.clearCache();
        }
        SwaggerCompatController compat = swaggerCompatProvider.getIfAvailable();
        if (compat != null) {
            compat.clearCache();
        }
        Map<String, String> result = new HashMap<>();
        result.put("status", "success");
        result.put("message", "缓存已清除");
        result.put("timestamp", String.valueOf(System.currentTimeMillis()));
        return result;
    }

    /**
     * 导出指定接口的 Markdown 文档
     */
    @RequestMapping(
        value = {"/api-dashboard/export-md", "/swagger-resources/sky-export-md"},
        method = {RequestMethod.GET, RequestMethod.POST},
        produces = "text/markdown;charset=UTF-8"
    )
    public ResponseEntity<String> exportMd(@RequestParam String url,
                                           @RequestParam(required = false) String responseBody,
                                           WebRequest request) {
        Map<String, String> endpoint = metadataServiceProvider.getObject().findEndpointByUrl(url, getBaseUrl(request));
        String content = (endpoint == null)
            ? "# 找不到接口\n\n在当前注册表中未找到请求的 API URL。\n\nURL: " + url
            : markdownExportServiceProvider.getObject().renderEndpointMarkdown(endpoint, responseBody);
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"api-doc.md\"")
            .contentType(MediaType.parseMediaType("text/markdown;charset=UTF-8"))
            .body(content);
    }

    private String getBaseUrl(WebRequest request) {
        String contextPath = (request != null) ? request.getContextPath() : "";
        return contextPath == null ? "" : contextPath;
    }

    private String escapeJs(String input) {
        return input.replace("\\", "\\\\")
            .replace("'", "\\'")
            .replace("\r", "")
            .replace("\n", "")
            .replace("<", "\\u003c")
            .replace(">", "\\u003e");
    }
}
