package com.sky.core.config;

import com.sky.core.controller.ApiDashboardController;
import com.sky.core.controller.DashboardExceptionHandler;
import com.sky.core.controller.SwaggerCompatController;
import com.sky.core.service.ApiMetadataService;
import com.sky.core.service.MarkdownExportService;
import com.sky.core.service.SkyConfigStoreService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

/**
 * API Dashboard 自动配置类
 * <p>
 * 采用显式 {@link Import} 白名单注册组件，彻底消除启动期 Classpath 扫描开销；
 * 仅在 Servlet Web 应用且 {@code sky.core.enabled=true}（默认）时激活，
 * 非 Web / WebFlux 宿主或显式关闭时 0 Bean 注册、彻底零侵入。
 * </p>
 *
 * @see com.sky.core.annotation.EnableApiDashboard
 * @since 1.0.0
 */
@Configuration("skyCoreApiDashboardConfig")
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@ConditionalOnProperty(prefix = "sky.core", name = "enabled", havingValue = "true", matchIfMissing = true)
@Import({
    WebConfig.class,
    ApiDashboardController.class,
    SwaggerCompatController.class,
    DashboardExceptionHandler.class,
    ApiMetadataService.class,
    MarkdownExportService.class,
    SkyConfigStoreService.class
})
public class ApiDashboardConfig {
}
