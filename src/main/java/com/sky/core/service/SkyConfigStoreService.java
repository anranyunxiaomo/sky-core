package com.sky.core.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Sky Core 服务端轻量本地文件配置持久化服务（零数据库依赖、懒加载）
 * <p>
 * 仅持久化共享的环境配置组（hostPresets / activeEnvId）与远程聚合服务列表（remoteServices），
 * 实现换浏览器不丢配置与多服务聚合时自动同步远程服务环境。
 * </p>
 */
@Service("skyCoreConfigStoreService")
@Lazy
public class SkyConfigStoreService {

    private static final Logger log = LoggerFactory.getLogger(SkyConfigStoreService.class);
    private static final long MAX_CONFIG_BYTES = 512 * 1024L;

    @Value("${sky.core.storage.enabled:true}")
    private boolean storageEnabled;

    @Value("${sky.core.storage.path:}")
    private String customStoragePath;

    @Value("${spring.application.name:default}")
    private String applicationName;

    @Autowired
    private ObjectProvider<ObjectMapper> objectMapperProvider;

    private volatile ObjectMapper fallbackMapper;

    /**
     * 读取服务端已保存的环境与服务配置
     *
     * @return 配置 Map，未启用或文件不存在时返回空 Map
     */
    @SuppressWarnings("unchecked")
    public synchronized Map<String, Object> loadConfig() {
        if (!storageEnabled) {
            return Collections.emptyMap();
        }
        Path file = resolveStoragePath();
        if (!Files.exists(file)) {
            return Collections.emptyMap();
        }
        try {
            if (Files.size(file) > MAX_CONFIG_BYTES) {
                log.warn("Sky Core 配置文件超过 512KB 上限，已跳过读取: {}", file);
                return Collections.emptyMap();
            }
            String json = new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
            Map<String, Object> parsed = resolveMapper().readValue(json, Map.class);
            return parsed != null ? parsed : Collections.emptyMap();
        } catch (Exception ex) {
            log.debug("读取 Sky Core 服务端配置失败: {}", file, ex);
            return Collections.emptyMap();
        }
    }

    /**
     * 原子写入环境与远程服务配置到服务端本地 JSON 文件
     *
     * @param payload 前端提交的配置快照
     * @return 是否写入成功
     */
    public synchronized boolean saveConfig(Map<String, Object> payload) {
        if (!storageEnabled || payload == null) {
            return false;
        }
        Path file = resolveStoragePath();
        try {
            Map<String, Object> safeData = new LinkedHashMap<>();
            if (payload.containsKey("hostPresets")) safeData.put("hostPresets", payload.get("hostPresets"));
            if (payload.containsKey("activeEnvId")) safeData.put("activeEnvId", payload.get("activeEnvId"));
            if (payload.containsKey("remoteServices")) safeData.put("remoteServices", payload.get("remoteServices"));
            safeData.put("updatedAt", System.currentTimeMillis());

            byte[] bytes = resolveMapper().writerWithDefaultPrettyPrinter().writeValueAsBytes(safeData);
            if (bytes.length > MAX_CONFIG_BYTES) {
                log.warn("Sky Core 配置体积超出 512KB 限制，拒绝写入");
                return false;
            }
            if (file.getParent() != null) {
                Files.createDirectories(file.getParent());
            }
            Path tmp = file.resolveSibling(file.getFileName().toString() + ".tmp");
            Files.write(tmp, bytes, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            try {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
            return true;
        } catch (Exception ex) {
            log.debug("写入 Sky Core 服务端配置失败: {}", file, ex);
            return false;
        }
    }

    private Path resolveStoragePath() {
        if (customStoragePath != null && !customStoragePath.trim().isEmpty()) {
            return Paths.get(customStoragePath.trim());
        }
        String safeApp = (applicationName == null ? "default" : applicationName).replaceAll("[^a-zA-Z0-9._-]", "_");
        return Paths.get(System.getProperty("user.home"), ".sky-core", "config-" + safeApp + ".json");
    }

    private ObjectMapper resolveMapper() {
        ObjectMapper shared = objectMapperProvider.getIfAvailable();
        if (shared != null) return shared;
        if (fallbackMapper == null) {
            fallbackMapper = new ObjectMapper();
        }
        return fallbackMapper;
    }
}
