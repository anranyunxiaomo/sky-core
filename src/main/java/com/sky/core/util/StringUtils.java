package com.sky.core.util;

/**
 * 字符串工具类
 * <p>
 * 提供常用的字符串处理方法，避免代码重复。
 * 从 ApiDashboardController 中提取的通用工具方法。
 * </p>
 * 
 * @author Sky Team
 * @since 1.0.0
 */
public class StringUtils {
    
    /**
     * 获取非空字符串，如果为 null 或空则返回默认值
     * 
     * @param value 原始值
     * @param defaultValue 默认值
     * @return 非空字符串
     */
    public static String getOrDefault(String value, String defaultValue) {
        return (value != null && !value.isEmpty()) ? value : defaultValue;
    }
    
    /**
     * 检查字符串是否为 null 或空
     * 
     * @param str 待检查的字符串
     * @return true 如果为 null 或空
     */
    public static boolean isNullOrEmpty(String str) {
        return str == null || str.isEmpty();
    }

    /**
     * 判断当前激活的 Profile 配置是否包含开发环境（兼容多 Profile 如 dev,local）
     *
     * @param activeProfile spring.profiles.active 原始配置值
     * @return 是否处于开发环境
     */
    public static boolean isDevelopmentProfile(String activeProfile) {
        if (isNullOrEmpty(activeProfile)) {
            return false;
        }
        for (String profile : activeProfile.split(",")) {
            String trimmed = profile.trim();
            if ("dev".equalsIgnoreCase(trimmed) || "development".equalsIgnoreCase(trimmed)) {
                return true;
            }
        }
        return false;
    }
    
    /**
     * 清理 JavaDoc 描述，替换特殊字符
     * <p>
     * 主要用于处理从 JavaDoc 中读取的描述信息，确保：
     * <ul>
     *   <li>将管道符 "|" 替换为斜杠 "/" （避免与分隔符冲突）</li>
     *   <li>将换行符替换为空格（保持单行显示）</li>
     * </ul>
     * </p>
     * 
     * @param desc JavaDoc 描述文本
     * @param defaultValue 默认值（当 desc 为 null 时返回）
     * @return 清理后的描述文本
     */
    public static String cleanJavaDocDescription(String desc, String defaultValue) {
        if (desc == null) {
            return defaultValue;
        }
        return desc.replace("|", "/").replace("\n", " ");
    }

    /**
     * 提取多行 JavaDoc 的首行摘要，避免模块名或接口标题过长
     *
     * @param desc         原始 JavaDoc 文本
     * @param defaultValue 默认值（当 desc 为空或首行为空时返回）
     * @return 首行摘要文本
     */
    public static String extractFirstLine(String desc, String defaultValue) {
        if (desc == null) {
            return defaultValue;
        }
        String[] lines = desc.split("\\r?\\n");
        for (String line : lines) {
            String trimmed = line.replace("|", "/").trim();
            if (!trimmed.isEmpty()) {
                return trimmed;
            }
        }
        return defaultValue;
    }
    
    /**
     * 格式化参数详情为固定格式
     * <p>
     * 将参数信息格式化为 "name|type|location|description" 的形式，
     * 便于后续解析和展示。
     * </p>
     * 
     * @param name 参数名
     * @param type 参数类型（如 String, Integer 等）
     * @param location 参数位置（Query/Path/Body）
     * @param description 参数描述
     * @return 格式化后的字符串，格式：name|type|location|description
     */
    public static String formatParameterDetail(String name, String type, 
                                               String location, String description) {
        return String.format("%s|%s|%s|%s", name, type, location, description);
    }

    /**
     * 格式化参数详情（包含必填标记与默认值）
     *
     * @param name         参数名
     * @param type         参数类型
     * @param location     参数位置（Query/Path/Body/Header/File）
     * @param description  参数描述
     * @param required     是否必填
     * @param defaultValue 默认值（无则传空串）
     * @return 格式：name|type|location|description|required|defaultValue
     */
    public static String formatParameterDetail(String name, String type, String location,
                                               String description, boolean required, String defaultValue) {
        String safeDefault = (defaultValue == null || "\n\t\t\n\t\t\n\uE000\uE001\uE002\n\t\t\t\t\n".equals(defaultValue))
            ? "" : defaultValue.replace("|", "/").trim();
        // 无默认值时不追加末尾 "|"，避免与 "||" 行分隔符拼接成 "|||" 导致解析列错位
        if (safeDefault.isEmpty()) {
            return String.format("%s|%s|%s|%s|%s", name, type, location, description, required);
        }
        return String.format("%s|%s|%s|%s|%s|%s", name, type, location, description, required, safeDefault);
    }
}
