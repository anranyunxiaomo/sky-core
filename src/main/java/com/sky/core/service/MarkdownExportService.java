package com.sky.core.service;

import org.springframework.context.annotation.Lazy;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.util.StreamUtils;

import java.util.Base64;
import java.util.Map;

import static com.sky.core.util.StringUtils.getOrDefault;
import static com.sky.core.util.StringUtils.isNullOrEmpty;

/**
 * Markdown 文档导出业务服务（懒加载）
 * <p>
 * Logo 图片采用首次导出时按需加载（Initialization-on-demand），启动阶段零 I/O 与内存开销。
 * </p>
 */
@Service("skyCoreMarkdownExportService")
@Lazy
public class MarkdownExportService {

    private static final int MARKDOWN_BUILDER_CAPACITY = 4096;
    private static final int LOGO_WIDTH_PX = 64;
    private static final String LOGO_RESOURCE_PATH = "META-INF/sky-core/static/images/sky-logo.png";

    /**
     * 懒加载 Logo Base64（仅在首次调用导出时触发读取）
     */
    private static class LogoHolder {
        private static final String BASE64 = loadLogoBase64();

        private static String loadLogoBase64() {
            try {
                ClassPathResource resource = new ClassPathResource(LOGO_RESOURCE_PATH);
                if (!resource.exists()) {
                    return null;
                }
                byte[] bytes = StreamUtils.copyToByteArray(resource.getInputStream());
                return Base64.getEncoder().encodeToString(bytes);
            } catch (Exception ignored) {
                return null;
            }
        }
    }

    /**
     * 根据接口元数据与可选实时响应体生成 Markdown 文档
     *
     * @param ep           单接口元数据
     * @param responseBody 可选实时响应体 JSON
     * @return Markdown 文本
     */
    public String renderEndpointMarkdown(Map<String, String> ep, String responseBody) {
        StringBuilder sb = new StringBuilder(MARKDOWN_BUILDER_CAPACITY);

        String logo = LogoHolder.BASE64;
        if (logo != null && !logo.isEmpty()) {
            sb.append("<div align=\"center\">\n")
              .append("  <img src=\"data:image/png;base64,").append(logo)
              .append("\" width=\"").append(LOGO_WIDTH_PX)
              .append("\" style=\"border-radius: 50%;\" />\n")
              .append("</div>\n\n");
        }

        String title = getOrDefault(ep.get("description"), getOrDefault(ep.get("function"), "未命名接口"));
        sb.append("# ").append(title).append("\n\n");

        sb.append("## 基本信息\n")
          .append("| 项目 | 内容 |\n")
          .append("| --- | --- |\n")
          .append("| **接口路径** | `").append(getOrDefault(ep.get("path"), "unknown")).append("` |\n")
          .append("| **请求方法** | ").append(getOrDefault(ep.get("method"), "ALL")).append(" |\n")
          .append("| **控制器** | ").append(getOrDefault(ep.get("bean"), "unknown")).append(" |\n\n");

        appendRequestParams(sb, ep.get("requestParamsDetailed"));

        String body = ep.get("bodyTemplate");
        if (!isNullOrEmpty(body)) {
            sb.append("## 请求体示例\n```json\n").append(body).append("\n```\n\n");
        }

        appendResponseSection(sb, ep.get("responseFieldsDetailed"), ep.get("responseBodyTemplate"));

        if (!isNullOrEmpty(responseBody)) {
            sb.append("## 实际响应结果\n```json\n").append(responseBody).append("\n```\n");
        }

        sb.append("\n---\n\n<div align=\"right\">\n  <sub>由天枢系统为你生成</sub>\n</div>\n");
        return sb.toString();
    }

    private void appendRequestParams(StringBuilder sb, String detailedParams) {
        sb.append("## 请求参数\n");
        if (isNullOrEmpty(detailedParams)) {
            sb.append("*无参数*\n\n");
            return;
        }
        sb.append("| 参数名 | 类型 | 位置 | 必填 | 描述 |\n")
          .append("| --- | --- | --- | --- | --- |\n");
        for (String pStr : detailedParams.split("\\|\\|")) {
            if (pStr.trim().isEmpty()) {
                continue;
            }
            String[] parts = pStr.split("\\|");
            if (parts.length >= 4) {
                String req = (parts.length >= 5 && "true".equals(parts[4])) ? "是" : "否";
                sb.append("| ").append(parts[0])
                  .append(" | `").append(parts[1]).append("` | ")
                  .append(parts[2]).append(" | ").append(req).append(" | ")
                  .append(parts[3]).append(" |\n");
            } else {
                sb.append("| ").append(pStr).append(" | - | - | - | - |\n");
            }
        }
        sb.append("\n");
    }

    private void appendResponseSection(StringBuilder sb, String respFields, String respTemplate) {
        sb.append("## 响应参数\n");
        if (!isNullOrEmpty(respFields)) {
            sb.append("| 字段名 | 类型 | 描述 |\n")
              .append("| --- | --- | --- |\n");
            for (String fStr : respFields.split("\\|\\|")) {
                if (fStr.trim().isEmpty()) {
                    continue;
                }
                String[] parts = fStr.split("\\|");
                if (parts.length >= 3) {
                    sb.append("| ").append(parts[0])
                      .append(" | `").append(parts[1]).append("` | ")
                      .append(parts[2]).append(" |\n");
                }
            }
            sb.append("\n");
        }
        if (!isNullOrEmpty(respTemplate) && !"{}".equals(respTemplate)) {
            sb.append("### 响应示例\n```json\n").append(respTemplate).append("\n```\n");
        }
    }
}
