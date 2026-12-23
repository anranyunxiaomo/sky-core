package com.sky.core.config;

import com.sky.core.util.SpringCompatUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Sky Core Web MVC 配置
 * <p>
 * 1. 将静态资源映射至 {@code /webjars/sky-core/**}，直接兼容宿主已有的 Swagger 静态资源白名单；
 * 2. 仅对 Sky Core 文档端点开放 CORS，避免覆盖或干扰主业务服务的跨域策略。
 * </p>
 */
@Configuration("skyCoreWebConfig")
@ConditionalOnProperty(prefix = "sky.core", name = "enabled", havingValue = "true", matchIfMissing = true)
public class WebConfig implements WebMvcConfigurer {

    private static final String[] DASHBOARD_CORS_PATHS = {
        "/api-dashboard/**"
    };

    private static final String[] SWAGGER_CORS_PATHS = {
        "/v2/api-docs",
        "/v3/api-docs",
        "/swagger-resources/**",
        "/swagger-ui.html"
    };

    @Value("${sky.core.swagger.enabled:true}")
    private boolean swaggerEnabled;

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/webjars/sky-core/**")
            .addResourceLocations("classpath:/META-INF/sky-core/static/");
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registerCors(registry, DASHBOARD_CORS_PATHS);
        if (swaggerEnabled) {
            registerCors(registry, SWAGGER_CORS_PATHS);
        }
    }

    private void registerCors(CorsRegistry registry, String[] paths) {
        for (String path : paths) {
            CorsRegistration reg = registry.addMapping(path);
            SpringCompatUtils.configureCorsAllowAll(reg);
            reg.allowedMethods("GET", "POST", "OPTIONS")
               .allowedHeaders("*")
               .allowCredentials(true);
        }
    }
}
