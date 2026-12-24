# Sky Core（天枢）

[![Maven Central](https://img.shields.io/maven-central/v/io.github.anranyunxiaomo/sky-core.svg?label=Maven%20Central)](https://central.sonatype.com/artifact/io.github.anranyunxiaomo/sky-core)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Build Status](https://github.com/anranyunxiaomo/sky-core/actions/workflows/deploy.yml/badge.svg)](https://github.com/anranyunxiaomo/sky-core/actions)

面向 Spring Boot 项目的**零侵入、零传递依赖**轻量级接口文档与多服务在线调试组件。直接解析 Spring MVC 路由与标准 JavaDoc 注释，开箱兼容 Swagger 2.0 协议端点（`/v2/api-docs`、`/swagger-ui.html`），支持纯前端多微服务聚合查看与独立环境调试。

---

## 定位与替代目标

- **用来做什么**：为 Spring Boot 单体或微服务项目提供**免注解、零启动开销**的在线接口文档生成与多服务统一调试工作台。
- **用来替换什么**：
  1. **替代 Springfox / Springdoc / Knife4j 等传统 Swagger 方案**：不再需要在业务代码里堆砌 `@Api`、`@ApiOperation`、`@Schema` 注解，彻底消除第三方依赖冲突与启动期全量扫描开销。
  2. **替代「文档页 + Postman」割裂的日常联调方式**：在同一页面完成多微服务接口检索、环境组（Host + Headers）切换、Token 自动回写、cURL 粘贴与请求历史留存。

---

## 核心特性

| 维度 | 核心能力 |
| :--- | :--- |
| **零侵入解析** | 无需编写 `@Api` / `@Schema` 等 Swagger 注解，自动解析 Spring MVC 路由、标准 JavaDoc、多层嵌套泛型与父类泛型 |
| **零依赖隔离** | 除 `provided` 的 `spring-boot-starter-web` 外无任何传递依赖；兼容 Spring Boot 2.x / 3.x；启动零扫描、零 I/O、懒加载 |
| **多服务聚合** | 纯页面动态接入多个远程 Sky Core 服务（零 `application.yml` 配置），支持「全部聚合 / 单服务独立」自由切换与跨服务检索 |
| **环境组绑定** | 统一管理 `名称 + Host + 全局 Headers` 环境配置组；支持每个远程服务独立维护多套 Host 环境与专属请求头 |
| **高效调试台** | 原生 JSON 语法高亮编辑器、cURL 粘贴自动解析、一键提取 Token 回写环境、响应搜索计数跳转、浅/深色主题切换 |
| **协议与导出** | 内置 Swagger 2.0 兼容端点，支持一键导出 `cURL`、`Axios`、`TypeScript`、`Postman v2.1` 与全量 `Markdown` |

---

## 快速接入

### 1. 引入依赖（JDK 8+ / Spring Boot 2.x & 3.x）

**Maven**
```xml
<dependency>
    <groupId>io.github.anranyunxiaomo</groupId>
    <artifactId>sky-core</artifactId>
    <version>2.0.3</version>
</dependency>
```

**Gradle**
```groovy
implementation 'io.github.anranyunxiaomo:sky-core:2.0.3'
```

### 2. 启动类启用

```java
import com.sky.core.annotation.EnableApiDashboard;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@EnableApiDashboard
public class Application {
    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }
}
```

### 3. 访问端点

| 路径 | 说明 |
| :--- | :--- |
| `GET /api-dashboard` | 天枢独立文档与调试工作台（关闭 Swagger 兼容后仍可用） |
| `GET /swagger-ui.html` | Swagger UI 兼容入口（受 `sky.core.swagger.enabled` 控制） |
| `GET /v2/api-docs` / `/v3/api-docs` | 标准 Swagger 2.0 JSON，供 Apifox / Postman / 内部平台拉取 |
| `GET /swagger-resources` | Springfox 标准资源发现端点 |
| `GET /swagger-resources/sky-meta` | 页面元数据接口（兼容 `/api-dashboard/meta`） |
| `GET /swagger-resources/sky-refresh` | 清除元数据、Swagger 与 JavaDoc 缓存 |
| `GET/POST /swagger-resources/sky-export-md` | 导出单接口 Markdown 文档 |

---

## 功能与使用指南

### 1. 标准 JavaDoc 注释解析

控制器、接口方法及 DTO/VO 字段直接编写标准 JavaDoc，框架自动提取首行作为模块/接口标题，并识别 `@NotNull`、`@NotBlank`、`@NotEmpty`、`@RequestParam(required = true)` 必填标记与 `defaultValue` 默认值：

```java
/**
 * 商品管理
 * 负责商品的查询、创建与上下架
 */
@RestController
@RequestMapping("/products")
public class ProductController {

    /**
     * 根据 ID 查询商品详情
     *
     * @param id 商品 ID
     */
    @GetMapping("/{id}")
    public Result<ProductVO> getDetail(@PathVariable Long id) {
        return service.findById(id);
    }
}
```

### 2. 多服务聚合与独立查看

- **全屏服务管理页**：点击左侧目录顶部 **`+ 服务`** 进入主工作台「多服务聚合管理」页，通过远程服务元数据 URL 动态接入其他微服务，无需修改 `application.yml` 或重启服务。
- **一服务多套 Host 环境**：每个远程服务支持维护多套 `Host + 专属 Headers` 环境，在表格行内下拉即可秒切激活环境，并支持独立启停。
- **聚合 / 单服务切换**：左侧目录顶部下拉框支持在 **「全部服务」**、**「当前服务」** 与 **「指定远程服务」** 间切换；远程接口自动带来源服务名称徽章，且跨服务同名路径（如 `/login`）的草稿、收藏与快捷标签完全隔离。
- **零实时冗余请求**：远程元数据默认采用 `sessionStorage` 会话缓存，仅在主动点击 `↻` 刷新时按需重新拉取。

### 3. 环境配置组与请求头优先级

- **环境配置中心**：点击顶栏环境胶囊 → 「管理环境配置…」打开独立大弹窗，按 `名称 + Host + 全局 Headers` 一体化管理开发/测试/预发环境；点击顶栏环境胶囊可 1 秒速切。
- **Headers 合并优先级**：发送请求时按 **`全局环境 Headers < 当前服务专属 Headers < 单接口自定义 Headers`** 忽略大小写去重覆盖，杜绝鉴权头重复拼接导致的 401；支持 `转 KV` 与 `格式化 JSON` 无损互转。
- **Token 自动闭环**：调试登录接口后点击响应区「Token」，自动提取 `token` / `accessToken` 写入 `Authorization` 并同步回写至当前激活的环境组。

### 4. 调试工作台与快捷键

| 快捷键 / 操作 | 功能说明 |
| :--- | :--- |
| `⌘ / Ctrl + K` | 聚焦顶部搜索框，支持 `↑ / ↓` 选择接口、`Enter` 直达、`Esc` 清空 |
| `⌘ / Ctrl + Enter` | 立即发送当前请求（发送中点击「取消」可通过 `AbortController` 中止） |
| 地址栏粘贴 `cURL` | 自动解析方法、URL、Headers 与 Body 回填至表单 |
| 响应搜索框 `Enter` | 展示命中计数（如 `1/6`）并逐条平滑滚动高亮定位 |
| 标签栏中键点击 | 快速关闭对应接口标签，支持一键「关闭其他」 |
| `Esc` | 关闭当前弹窗或退出响应全屏放大视图 |
| 顶栏 `☾ / ☀` 按钮 | 一键切换浅色 / 深色模式（持久化至 `localStorage`） |

---

## 配置与集成

### 1. `application.yml` 配置项

```yaml
sky:
  core:
    enabled: true        # 总开关；设为 false 时不注册任何 Bean（生产环境可彻底关闭）
    swagger:
      enabled: true      # Swagger 2.0 兼容开关；宿主已有 Springfox/Springdoc 时设为 false
    demo:
      enabled: false     # 内置演示接口开关（已发布的依赖 JAR 物理剔除演示类）
```

### 2. 安全白名单与加解密放行

若宿主项目开启了鉴权、防重放或加解密拦截，需放行以下 6 个路径（或直接引用内置常量 `SkyCorePaths.PUBLIC_PATHS`）：

```yaml
exclude-paths:
  - /swagger-ui.html
  - /v2/api-docs
  - /v3/api-docs
  - /swagger-resources/**
  - /webjars/sky-core/**
  - /api-dashboard/**
```

```java
// Spring Security / HandlerInterceptor 放行示例
http.authorizeRequests().antMatchers(SkyCorePaths.PUBLIC_PATHS).permitAll();
```

### 3. Nginx 反向代理（剥离前缀场景）

当服务部署在 `http://host:10081/api/news/` 等反代前缀下时，前端所有静态资源采用相对路径，元数据接口自动根据 `window.location.pathname` 推导前缀，无需额外配置即可直接访问 `http://host:10081/api/news/swagger-ui.html`。

### 4. 生产环境 JAR 保留 JavaDoc 注释

服务器运行 JAR 时若需保留中文 JavaDoc，在业务项目 `pom.xml` 中将 `.java` 文件打包进资源目录：

```xml
<build>
    <resources>
        <resource><directory>src/main/resources</directory></resource>
        <resource>
            <directory>src/main/java</directory>
            <includes><include>**/*.java</include></includes>
            <filtering>false</filtering>
        </resource>
    </resources>
</build>
```

---

## 宿主机隔离与零开销架构保障

- **启动零开销**：采用显式 `@Import` 注册，无 `@ComponentScan` 包扫描、无启动期反射与 I/O；下游服务全部 `@Lazy` + `ObjectProvider` 按需懒加载，不生成无用 CGLIB 代理。
- **零冲突命名空间**：全部 Spring Bean 使用 `skyCore*` 前缀；静态资源隔离于 `META-INF/sky-core/`；支持多 `RequestMappingHandlerMapping` 宿主（兼容 Actuator / OpenFeign）。
- **运行时安全**：单接口反射异常采用 `Throwable` 舱壁隔离并输出 `debug` 日志，绝不影响主业务；JavaDoc 缓存采用 `WeakHashMap` + `SoftReference` 与容量上限，容器销毁时通过 `DisposableBean` 主动释放；支持 `dev,local` 等多 Profile 开发环境识别。

---

## 常见问题排查

| 现象 | 原因与解决方法 |
| :--- | :--- |
| 打开页面返回 401/403 或签名校验失败 | 宿主鉴权/加解密过滤器拦截了文档路径，按上文将 `SkyCorePaths.PUBLIC_PATHS` 加入白名单 |
| Nginx 反代访问 404 或无样式 | 确认 `proxy_pass` 末尾带 `/` 正确剥离前缀，且白名单放行了 `/webjars/sky-core/**` |
| 与宿主 Swagger / Knife4j 冲突 | 设置 `sky.core.swagger.enabled: false`，改用 `/api-dashboard` 独立入口 |
| 部署 JAR 后缺少中文注释 | 在业务项目 `pom.xml` 配置 `<resources>` 将 `.java` 文件打入 JAR |
| 改完接口后列表未更新 | 非 `dev` Profile 默认开启缓存，点击目录顶部 `↻` 或访问 `/swagger-resources/sky-refresh` 即可重建 |

---

## 与传统 Swagger-UI 对比

| 对比项 | Swagger-UI（Springfox / Springdoc） | Sky Core |
| :--- | :--- | :--- |
| 代码侵入 | 需大量 `@Api` / `@Schema` 注解 | 零注解，直接解析标准 JavaDoc |
| 传递依赖 | 依赖链较重，易引发版本冲突 | 零传递依赖，兼容 Spring Boot 2.x / 3.x |
| 多服务聚合 | 需额外搭建聚合网关或中心化服务 | 纯前端零配置动态接入，支持多套 Host/Headers 切换 |
| 调试体验 | 刷新丢参数，缺乏环境管理 | 草稿持久化、环境组绑定、Token 回写、cURL 粘贴、深色模式 |
| 启动开销 | 启动期全量扫描构建文档树 | 启动零扫描、零 I/O，首次访问按需懒加载 |

---

## 局限性与适用边界（坦诚说明）

为了帮助您准确评估是否适合接入，以下明确列出 Sky Core 当前的局限与不适用场景：

| 局限项 | 具体说明与应对方式 |
| :--- | :--- |
| **仅支持 Servlet Web（Spring MVC）** | 不支持 Spring WebFlux 响应式路由、gRPC、GraphQL 或 Dubbo RPC 接口 |
| **中文注释依赖 `.java` 源码** | Java 字节码不保留 JavaDoc；本地运行自动读取 `src/main/java`，服务器跑 JAR 时若未按上文配置打入 `.java` 文件，将退化为仅展示英文方法与字段名 |
| **无中心化团队协作后台** | 环境配置组、远程服务列表与调试草稿均存在浏览器 `localStorage`，不支持多人实时云端同步、接口版本审批或自动化测试套件（团队共享需通过「导出/导入配置 JSON」） |
| **多服务聚合受浏览器网络与 CORS 约束** | 远程服务拉取由浏览器直接发起，目标服务须已接入 `sky-core`（内置 CORS）或通过同一网关暴露；浏览器无法直达的隔离内网服务无法聚合 |
| **协议兼容定位于 Swagger 2.0** | `/v2/api-docs` 与 `/v3/api-docs` 输出标准 Swagger 2.0 JSON 结构，暂不支持 OpenAPI 3.1 的 `oneOf`/`anyOf` 或复杂 OAuth2 交互式授权流 |

---

## 本地开发与构建

```bash
git clone https://github.com/anranyunxiaomo/sky-core.git
cd sky-core

# 启动本地调试服务（开启内置演示接口）
mvn spring-boot:run -Dspring-boot.run.arguments="--sky.core.demo.enabled=true"

# 编译打包并安装至本地 Maven 仓库
mvn clean install -DskipTests
```

## 许可证

[Apache 2.0](LICENSE)
