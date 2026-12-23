package com.sky.core.util;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.lang.ref.SoftReference;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.LoggerFactory;

/**
 * JavaDoc 源码读取器 (Zero-Dependency)
 * <p>
 * 策略：
 * 1. 优先尝试读取本地源码文件 (Dev 环境)
 * 2. 降级尝试读取 Classpath 中的源码资源 (Prod 环境，需用户打包源码)
 * </p>
 */
public class JavaDocReader {

    private static final String SRC_FOLDER = "src/main/java";
    private static final long MAX_SOURCE_BYTES = 512L * 1024L;
    private static final int MAX_SOURCE_LINES = 5000;
    // 使用弱键（防 DevTools/动态 ClassLoader Metaspace 泄漏）+ 软值（防堆内存 OOM）
    private static final java.util.Map<Class<?>, SoftReference<List<String>>> CACHE =
        java.util.Collections.synchronizedMap(new java.util.WeakHashMap<>());
    
    // ✅ 性能优化：预编译参数正则表达式
    private static final java.util.regex.Pattern PARAM_PATTERN = java.util.regex.Pattern.compile("@param\\s+(\\w+)\\s+(.*)");

    /**
     * 清除已缓存的源码行，释放内存并允许重新加载最新注释
     */
    public static void clearCache() {
        CACHE.clear();
    }

    public static String getMethodDescription(Class<?> clazz, Method method) {
        List<String> lines = readSourceLines(clazz);
        if (lines == null || lines.isEmpty()) return null;

        String methodName = method.getName();
        // 简单的正则匹配方法声明
        String methodPattern = ".*\\s+" + methodName + "\\s*\\(.*";

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            if (line.contains(methodName) && !line.trim().startsWith("//") && !line.trim().startsWith("*") && line.matches(methodPattern)) {
                return extractCommentBlock(lines, i, false);
            }
        }
        return null;
    }

    public static String getParamDescription(Class<?> clazz, Method method, String paramName) {
        if (paramName == null || paramName.isEmpty()) return null;
        List<String> lines = readSourceLines(clazz);
        if (lines == null || lines.isEmpty()) return null;

        String methodName = method.getName();
        String methodPattern = ".*\\s+" + methodName + "\\s*\\(.*";

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            if (line.contains(methodName) && !line.trim().startsWith("//") && !line.trim().startsWith("*") && line.matches(methodPattern)) {
                String fullComment = extractCommentBlock(lines, i, true);
                if (fullComment == null) return null;
                // 按参数名精确匹配 @param <name> <desc>
                java.util.regex.Matcher m = PARAM_PATTERN.matcher(fullComment);
                while (m.find()) {
                    if (paramName.equals(m.group(1))) {
                        return m.group(2).trim();
                    }
                }
            }
        }
        return null;
    }

    public static String getFieldDescription(Class<?> clazz, String fieldName) {
        List<String> lines = readSourceLines(clazz);
        if (lines == null || lines.isEmpty()) return null;

        // 模式: Type fieldName = 或 Type fieldName;
        // 简化检查: 空白 + fieldName + 空白/分号/=
        String fieldPattern = ".*\\s+" + fieldName + "\\s*[=;].*";

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            // 先通过 contains 预过滤，避免对不相关行编译正则消耗 CPU
            if (line.contains(fieldName) && !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("return") && line.matches(fieldPattern)) {
                return extractCommentBlock(lines, i, false);
            }
        }
        return null;
    }

    public static String getClassDescription(Class<?> clazz) {
        List<String> lines = readSourceLines(clazz);
        if (lines == null || lines.isEmpty()) return null;

        String classPattern = ".*class\\s+" + clazz.getSimpleName() + ".*";

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            if (line.matches(classPattern) && !line.trim().startsWith("//") && !line.trim().startsWith("*")) {
                return extractCommentBlock(lines, i, false);
            }
        }
        return null;
    }

    /**
     * 核心读取逻辑：双模式支持（软引用防 OOM）
     */
    private static List<String> readSourceLines(Class<?> clazz) {
        SoftReference<List<String>> ref = CACHE.get(clazz);
        List<String> cached = (ref != null) ? ref.get() : null;
        if (cached != null) {
            return cached;
        }
        List<String> loaded = loadSourceLines(clazz);
        CACHE.put(clazz, new SoftReference<>(loaded));
        return loaded;
    }
    
    /**
     * 实际加载源码的逻辑
     */
    private static List<String> loadSourceLines(Class<?> clazz) {
        Package pkg = clazz.getPackage();
        String packagePath = (pkg != null && !pkg.getName().isEmpty()) ? pkg.getName().replace('.', '/') : "";
        String fileName = clazz.getSimpleName() + ".java";
        String relativePath = packagePath.isEmpty() ? fileName : packagePath + "/" + fileName;

        List<String> lines = null;

        // 1. 尝试本地文件系统 (Dev 模式，超过 512KB 自动跳过防止大文件占用堆内存)
        File sourceFile = new File(SRC_FOLDER + File.separator + relativePath);
        if (sourceFile.exists() && sourceFile.length() <= MAX_SOURCE_BYTES) {
            try {
                lines = Files.readAllLines(sourceFile.toPath(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                // 忽略，尝试 classpath
            }
        }

        // 2. 尝试 Classpath 资源 (Prod 模式 - 需要打包源码，限制最大行数防大文件内存膨胀)
        if (lines == null) {
            try (InputStream is = clazz.getResourceAsStream("/" + relativePath)) {
                if (is != null) {
                    lines = new ArrayList<>();
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = reader.readLine()) != null && lines.size() < MAX_SOURCE_LINES) {
                            lines.add(line);
                        }
                    }
                }
            } catch (IOException e) {
                LoggerFactory.getLogger(JavaDocReader.class).warn("Failed to load source for class {}", clazz.getName(), e);
            }
        }
        
        // 返回结果，如果为 null 则返回空列表（更安全）
        return lines != null ? lines : java.util.Collections.emptyList();
    }

    private static String extractCommentBlock(List<String> lines, int methodLineIdx, boolean includeTags) {
        for (int i = methodLineIdx - 1; i >= 0; i--) {
            String line = lines.get(i).trim();
            if (line.startsWith("@")) continue;
            if (line.endsWith("*/")) {
                StringBuilder comment = new StringBuilder();
                for (int j = i; j >= 0; j--) {
                    String cLine = lines.get(j).trim();
                    boolean isStart = cLine.startsWith("/**");
                    String clean = cLine.replaceAll("^/\\*+|\\*+/$|\\*", "").trim();
                    // 去除 HTML 标签 (例如 <p>, <b>) 获得纯净 UI
                    clean = clean.replaceAll("<[^>]+>", ""); 
                    
                    if (!includeTags && clean.startsWith("@")) {
                        if (isStart) return comment.toString();
                        continue;
                    }

                    if (!clean.isEmpty()) {
                        if (comment.length() > 0) comment.insert(0, "\n");
                        comment.insert(0, clean);
                    }
                    if (isStart) return comment.toString();
                }
            }
            if (line.isEmpty()) continue;
            return null;
        }
        return null;
    }
}
