package com.sky.core.config;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Sky Core 公开路径常量
 * <p>
 * 接入方可在 Spring Security 或自定义 HandlerInterceptor 中直接引用 {@link #PUBLIC_PATHS}
 * 放行文档页面、静态资源与 Swagger 兼容接口。所有核心页面与资源已默认对齐经典 Swagger 路径，
 * 若宿主已放行 Swagger 经典白名单则无需额外修改安全配置。
 * </p>
 */
public final class SkyCorePaths {

    private SkyCorePaths() {
    }

    /** 供宿主安全框架一行引入的白名单路径模式 */
    public static final String[] PUBLIC_PATHS = {
        "/swagger-ui.html",
        "/v2/api-docs",
        "/v3/api-docs",
        "/swagger-resources/**",
        "/webjars/sky-core/**",
        "/api-dashboard/**"
    };

    /** 需从业务接口扫描中过滤的内部端点精确路径集合 */
    public static final Set<String> INTERNAL_EXACT_PATHS = Collections.unmodifiableSet(
        new HashSet<>(Arrays.asList(
            "/error",
            "/api-dashboard",
            "/api-dashboard/debugger",
            "/api-dashboard/meta",
            "/api-dashboard/export-md",
            "/api-dashboard/refresh-cache",
            "/v2/api-docs",
            "/v3/api-docs",
            "/swagger-ui.html",
            "/swagger-resources",
            "/swagger-resources/configuration/ui",
            "/swagger-resources/configuration/security",
            "/swagger-resources/sky-meta",
            "/swagger-resources/sky-refresh",
            "/swagger-resources/sky-export-md"
        ))
    );
}
