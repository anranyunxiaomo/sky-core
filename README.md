<div align="center">

# Sky Core ☁️ （天枢）

**极简纯白质感的 Spring Boot API 调试工作台 & 零注解 Swagger 2.0 兼容引擎**

[![Maven Central](https://img.shields.io/maven-central/v/io.github.anranyunxiaomo/sky-core.svg?label=Maven%20Central)](https://central.sonatype.com/artifact/io.github.anranyunxiaomo/sky-core)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Build Status](https://github.com/anranyunxiaomo/sky-core/actions/workflows/deploy.yml/badge.svg)](https://github.com/anranyunxiaomo/sky-core/actions)

</div>

---

## 📖 简介 | Introduction

**天枢 (Sky Core)** 是面向 Spring Boot 应用的轻量级 **API 调试与文档中枢**。它坚持**零注解、零重依赖**原则，直接解析 Spring MVC 路由反射信息与源码 JavaDoc 注释，既提供高质感纯白极简调试工作台，又原生兼容 **Springfox Swagger 2.0 协议栈**，无需引入 `springfox` / `springdoc` 即可被外部接口管理平台、Apifox、Postman 直接抓取与导入。

---

## ✨ v2.0.0 核心特性

- **⬜ 极简纯白工作台**：采用 Apple 浅色同心圆角与一体化分屏布局，左侧分组导航 + 右侧统一请求/响应工作台，零构建依赖纯原生实现。
- **🔌 原生 Swagger 2.0 协议兼容**：内置 `/v2/api-docs`、`/v3/api-docs`、`/swagger-resources` 与 `/swagger-ui.html`（直接渲染天枢页面），静态资源映射至 `/webjars/sky-core/**`，全面对齐行业经典 Swagger 白名单路径。
- **🧬 泛型深度解析**：支持 `Result<UserDTO>`、`Page<List<OrderVO>>` 等嵌套泛型实参展开，自动识别 `BigDecimal`、`LocalDateTime`、`Enum` 与 `MultipartFile`。
- **⚡ 全能在线调试**：
  - **三模式请求**：支持 `Form/Query`、`JSON`、`File (MultipartFile)` 文件上传，自动拦截未填路径参数 `{id}`。
  - **Headers 双向编辑**：单接口与全局 Headers 均支持 `KV` 与 `JSON` 双向切换及一键格式化。
  - **一键提取 Token**：调试登录接口后，响应区一键提取 `token` / `accessToken` 写入全局 `Authorization: Bearer ...`。
  - **响应体与响应头**：支持 `响应体 | 响应头` 切换，自动识别并高亮 `text/plain` 中的合法 JSON。
- **🛠️ 生产力与导出工具**：支持 **TypeScript 接口生成**、**Axios 代码复制**、**cURL 复制**、**Mock 数据填充/模拟响应**、单接口 **Markdown 导出**及全量 **Postman Collection v2.1** 导出。
- **💾 本地持久化与配置中心**：自动保存每个接口的请求草稿与最近响应；支持**常用接口收藏置顶**、方法快捷筛选、多环境 Host 预设、请求历史单条删除与可配置过期周期（1 / 7 / 30 天 / 永久），以及配置 JSON 导出与导入。
- **🛡️ 生产安全隔离**：依赖 JAR 打包时物理剔除本地演示控制器与配置文件；CORS 仅作用于文档端点，不干扰主业务跨域策略；内置 `sky.core.enabled` 一键总开关。

---

## ✅ 环境要求 | Requirements

- **JDK**: 1.8 +
- **Spring Boot**: 2.x（Swagger 兼容层零 `javax.servlet` 强依赖）

---

## 🚀 快速开始 | Quick Start

### 1. 引入依赖

#### Maven
```xml
<dependency>
    <groupId>io.github.anranyunxiaomo</groupId>
    <artifactId>sky-core</artifactId>
    <version>2.0.0</version>
</dependency>
```

#### Gradle
```groovy
implementation 'io.github.anranyunxiaomo:sky-core:2.0.0'
```

### 2. 开启功能
在 Spring Boot 启动类上添加 **`@EnableApiDashboard`**：

```java
import com.sky.core.annotation.EnableApiDashboard;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@EnableApiDashboard
public class MyApplication {
    public static void main(String[] args) {
        SpringApplication.run(MyApplication.class, args);
    }
}
```

### 3. 访问与外部平台对接
启动项目后可直接访问以下端点：

| 端点 | 用途 |
| :--- | :--- |
| `GET /swagger-ui.html` | 打开天枢调试工作台（推荐，直接兼容老项目 Swagger 白名单） |
| `GET /api-dashboard` | 打开天枢调试工作台（兼容旧入口） |
| `GET /v2/api-docs` | 标准 Swagger 2.0 JSON（供外部平台 / Apifox / Postman 拉取） |
| `GET /v3/api-docs` | 兼容 OpenAPI 拉取路径（同构输出） |
| `GET /swagger-resources` | Springfox 标准资源发现端点 |

---

## 📝 编写文档 | Writing Docs

**无需任何 Swagger 注解**，标准 JavaDoc 注释即文档：

```java
/**
 * 📦 商品管理模块
 * (类注释首行作为模块分组名，完整注释保留在模块说明中)
 */
@RestController
@RequestMapping("/products")
public class ProductController {

    /**
     * 🔍 根据 ID 查询商品详情
     *
     * @param id 商品唯一标识
     */
    @GetMapping("/{id}")
    public Result<ProductVO> getDetail(@PathVariable Long id) {
        return service.findById(id);
    }

    /**
     * ✨ 创建新商品
     */
    @PostMapping("/create")
    public Result<Long> create(@RequestBody ProductCreateRequest request) {
        return service.create(request);
    }
}
```

DTO/VO 实体字段同样通过标准 JavaDoc 自动提取说明：

```java
public class ProductVO {
    /** 商品编号 */
    private Long productId;
    /** 商品单价 */
    private BigDecimal price;
}
```

---

## ⚙️ 配置项与安全白名单 | Configuration & Security

### 1. 可选配置（`application.yml`）

```yaml
sky:
  core:
    enabled: true           # 总开关，默认 true；生产环境设为 false 可彻底关闭所有文档端点
    swagger:
      enabled: true         # Swagger 2.0 兼容层开关，默认 true；若宿主已有 Springfox/Springdoc 可设为 false
    demo:
      enabled: false        # 演示接口开关，默认 false（打包后的依赖 JAR 已物理剔除演示类）
```

### 2. 主服务鉴权白名单放行
- 若主服务**原本已放行**经典 Swagger 白名单（`/swagger-ui.html`、`/v2/api-docs`、`/swagger-resources/**`、`/webjars/**`），**无需修改主服务任何安全代码**即可直接使用。
- 若主服务开启了全局鉴权且未放行 Swagger，可直接引用内置常量类 `com.sky.core.config.SkyCorePaths` 一行放行：

```java
import com.sky.core.config.SkyCorePaths;

// Spring Security 示例
http.authorizeRequests().antMatchers(SkyCorePaths.PUBLIC_PATHS).permitAll();

// 自定义 HandlerInterceptor 示例
registry.addInterceptor(authInterceptor).excludePathPatterns(SkyCorePaths.PUBLIC_PATHS);
```

### 3. 生产环境 JAR 展示 JavaDoc 注释
默认在本地开发环境直接读取源码注释；若希望在生产环境 JAR 运行时同样展示中文注释，可在业务项目 `pom.xml` 中将 `.java` 源码打入资源目录：

```xml
<build>
    <resources>
        <resource>
            <directory>src/main/resources</directory>
        </resource>
        <resource>
            <directory>src/main/java</directory>
            <includes>
                <include>**/*.java</include>
            </includes>
            <filtering>false</filtering>
        </resource>
    </resources>
</build>
```

---

## ⌨️ 快捷键 | Shortcuts

- `Ctrl / Cmd + K`：快速聚焦接口搜索框
- `Ctrl / Cmd + Enter`：发送当前调试请求
- `Esc`：关闭当前弹窗或历史悬浮面板

---

## 📋 v2.0.0 更新日志 | Changelog

- **UI 与架构重构**：全面重构为纯白极简 Apple 质感一体化工作台，前端拆分为 8 个原生 ES Module 与 3 个样式模块，清理全部历史冗余代码。
- **Swagger 2.0 兼容栈**：零依赖新增 `SwaggerCompatController` 与 `SwaggerSpecBuilder`，支持 `/v2/api-docs`、`/v3/api-docs`、`/swagger-resources` 及 `/swagger-ui.html` 直接渲染。
- **泛型与文件上传**：新增 `GenericTypeResolverUtils` 支持嵌套泛型响应展开与 `MultipartFile` 文件上传调试；修复 `JavaDocReader` 参数注释精准匹配及默认包判空。
- **调试效率增强**：新增 Headers `KV/JSON` 互转与格式化、一键提取响应 Token、响应体/响应头切换、Axios 代码复制、Postman v2.1 导出、接口收藏置顶、方法筛选、草稿自动保存及请求历史删除与过期清理周期。
- **生产级隔离**：新增 `SkyCorePaths` 白名单常量与 `sky.core.enabled` 总开关；收紧 CORS 仅限文档路径；依赖 JAR 物理剔除演示控制器与本地配置。

---

## 🛠 本地开发与构建 | Development

```bash
git clone https://github.com/anranyunxiaomo/sky-core.git
cd sky-core

# 本地启动并开启内置演示接口
mvn spring-boot:run -Dspring-boot.run.arguments="--sky.core.demo.enabled=true"

# 本地打包并安装到本地 Maven 仓库
mvn clean install -DskipTests
```

## 📄 许可证 | License

本项目采用 [Apache 2.0 许可证](LICENSE)。
