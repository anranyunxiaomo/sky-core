package com.sky.core.config;

import com.sky.core.util.SpringCompatUtils;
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
@Configuration
@ConditionalOnProperty(prefix = "sky.core", name = "enabled", havingValue = "true", matchIfMissing = true)
public class WebConfig implements WebMvcConfigurer {

    private static final String[] CORS_PATHS = {
        "/api-dashboard/**",
        "/v2/api-docs",
        "/v3/api-docs",
        "/swagger-resources/**",
        "/swagger-ui.html"
    };

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/webjars/sky-core/**")
            .addResourceLocations("classpath:/static/");
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        for (String path : CORS_PATHS) {
            CorsRegistration reg = registry.addMapping(path);
            SpringCompatUtils.configureCorsAllowAll(reg);
            reg.allowedMethods("GET", "POST", "OPTIONS")
               .allowedHeaders("*")
               .allowCredentials(true);
        }
    }
}
