# Sky Core（天枢）

[![Maven Central](https://img.shields.io/maven-central/v/io.github.anranyunxiaomo/sky-core.svg?label=Maven%20Central)](https://central.sonatype.com/artifact/io.github.anranyunxiaomo/sky-core)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Build Status](https://github.com/anranyunxiaomo/sky-core/actions/workflows/deploy.yml/badge.svg)](https://github.com/anranyunxiaomo/sky-core/actions)

面向 Spring Boot 项目的轻量级接口文档与在线调试组件。不要求写 Swagger 注解，直接解析 Spring MVC 映射与标准 JavaDoc 注释；同时提供 `/v2/api-docs`、`/v3/api-docs`、`/swagger-resources` 和 `/swagger-ui.html` 兼容端点，可直接接入 Apifox、Postman 或内部接口管理平台。

---

## 环境要求

- JDK 8+
- Spring Boot 2.x / 3.x（Servlet Web 应用；全库无 `javax.servlet` / `jakarta.servlet` 强耦合，除 `provided` 作用域的 `spring-boot-starter-web` 外无任何传递依赖）

---

## 快速接入

### 1. 添加依赖

Maven：

```xml
<dependency>
    <groupId>io.github.anranyunxiaomo</groupId>
    <artifactId>sky-core</artifactId>
    <version>2.0.1</version>
</dependency>
```

Gradle：

```groovy
implementation 'io.github.anranyunxiaomo:sky-core:2.0.1'
```

### 2. 启动类启用

在 Spring Boot 启动类加上 `@EnableApiDashboard`：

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

### 3. 访问地址

服务启动后访问以下路径即可：

| 路径 | 说明 |
| :--- | :--- |
| `GET /swagger-ui.html` | 文档与调试页面（受 `sky.core.swagger.enabled` 控制） |
| `GET /api-dashboard` | 文档与调试页面（独立入口，关闭 Swagger 兼容后仍可用） |
| `GET /v2/api-docs` | Swagger 2.0 JSON，供外部平台 / Apifox / Postman 拉取 |
| `GET /v3/api-docs` | 同构 JSON 拉取入口 |
| `GET /swagger-resources` | Springfox 资源发现端点 |
| `GET /swagger-resources/sky-meta` | 页面元数据接口（兼容 `/api-dashboard/meta`） |
| `GET /swagger-resources/sky-refresh` | 清除元数据、Swagger 与 JavaDoc 缓存 |
| `GET/POST /swagger-resources/sky-export-md` | 导出单接口 Markdown 文档 |

---

## 怎么使用

### 1. 注释写法（无需 Swagger 注解）

控制器、方法、参数和 DTO/VO 字段直接写标准 JavaDoc：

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

    /**
     * 批量创建商品
     */
    @PostMapping("/batch")
    public Result<List<Long>> batchCreate(@RequestBody List<ProductCreateRequest> items) {
        return service.batchCreate(items);
    }
}
```

```java
public class ProductVO {
    /** 商品编号 */
    private Long productId;
    /** 附件列表（支持多层 List<DTO> 与继承父类泛型递归展开） */
    private List<ProductFileVO> fileList;
}
```

- 类注释首行用作左侧分组名，完整注释写入模块说明。
- 字段上使用 `@NotNull`、`@NotBlank`、`@NotEmpty` 或 `@RequestParam(required = true)` 时，文档会自动标记必填；带 `defaultValue` 的参数会自动预填默认值。
- 支持解析多层嵌套泛型（如 `Result<Page<EditionVO>>`）、继承父类泛型（如 `EditionPage extends BasePage<EditionVO>`）以及 `@RequestBody DTO`、`@RequestBody List<DTO>` 和无注解业务 Query POJO。

### 2. 页面常用操作

- **接口导航与检索**：左侧支持按方法筛选（`全部 / GET / POST / PUT / DELETE`）、常用接口星标收藏置顶、一键折叠/展开分组与顶部 `↻` 一键刷新服务端接口缓存；按 `Ctrl/Cmd + K` 聚焦搜索框，回车直接选中首个匹配项；工作台顶部提供最近打开的多接口快捷标签栏（最多 8 个），支持点击秒切与单独关闭。
- **请求编辑**：
  - 按 HTTP 方法自动匹配协议：`GET` 锁定 `Form/Query`；`POST/PUT` 支持 `Form/Query`、`JSON`、`File`（`MultipartFile` 上传），在 `JSON` 和 `Form` 之间切换时自动同步字段。
  - Query 参数与单接口 Headers 均支持前置复选框行级启用/禁用，参数行下方保留 `Query/Path` 位置、类型、`* 必填` 与中文说明角标，填完值后依然清晰可见。
  - 地址栏可直接粘贴完整的 `curl` 命令，自动解析方法、URL、Headers 和 Body 回填到当前表单。
  - 请求体 JSON 与单接口 Headers JSON 均内置原生语法高亮编辑器（左侧行号槽、实时 JSON 语法校验状态条、支持一键「格式化 / 压缩」与 `Tab` 缩进）。
- **发送与响应处理**：
  - 按 `Ctrl/Cmd + Enter` 发送请求；请求耗时较长时可点击「取消」通过 `AbortController` 立即中止。
  - 响应区支持 `响应体 / 响应头 / 实际请求` 三栏切换（可直观查看实际发出的完整 URL、合并全局后的全部请求头与高亮请求体）、关键词过滤高亮、单击 JSON 字符串或数字值直接复制，以及一键「放大 / 还原」全屏浏览大响应体（支持 `Esc` 还原）。
  - 调试登录接口后，点击「提取 Token」可自动识别响应中的 `token` / `accessToken` 并写入全局 `Authorization: Bearer ...`。
  - 返回图片、PDF 或文件流（`Content-Disposition: attachment`）时自动提供预览与下载。
- **分享与导出**：
  - 选中接口会自动同步 URL Hash（如 `#POST:/demo/order`），复制浏览器链接可直接分享给同事定位到同一接口。
  - 工具栏支持复制 `cURL`、`Axios` 代码、生成 `TypeScript` 接口定义、填充/模拟响应 `Mock`、导出单接口 `Markdown`；配置弹窗支持导出**全量 Markdown** 与 **Postman Collection v2.1**。
- **环境预设与本地存储**：
  - 顶栏环境胶囊点击弹出轻量浮层，可 1 秒切换已保存的开发/测试/预发环境（自动同步对应环境 Headers），底部直达「配置与存储」弹窗。
  - 所有草稿和历史记录存在浏览器 `localStorage`（键名均带 `sky_` / `sky_core_` 前缀），支持历史单条删除、按周期自动清理（1/7/30 天/永久）以及配置 JSON 导入导出。
  - 左右分屏支持拖拽中间分割线调节宽度，双击分割线恢复默认比例。

### 3. 配置项（`application.yml`）

```yaml
sky:
  core:
    enabled: true        # 总开关。生产环境设为 false 时不执行组件扫描，不注册任何 Bean
    swagger:
      enabled: true      # Swagger 2.0 兼容开关。宿主已用 Springfox/Springdoc 时设为 false，完全退让 /swagger-ui.html、/v2/api-docs 及对应 CORS
    demo:
      enabled: false     # 本地调试演示接口开关（已打包的依赖 JAR 不含演示类）
```

### 4. 安全白名单与加解密/防重放放行

- **若主服务已放行传统 Swagger 白名单**（`/swagger-ui.html`、`/v2/api-docs`、`/swagger-resources/**`、`/webjars/**`），通常无需改动主服务代码即可直接使用。
- **若主服务开启了全局鉴权、接口加解密或防重放拦截**，需要放行以下路径：

YAML 白名单配置示例（如防重放、加解密过滤器的 `exclude-paths`）：

```yaml
exclude-paths:
  - /swagger-ui.html
  - /v2/api-docs
  - /v3/api-docs
  - /swagger-resources/**
  - /webjars/sky-core/**
  - /api-dashboard/**
```

Java 代码放行示例（直接引用内置常量 `SkyCorePaths.PUBLIC_PATHS`）：

```java
import com.sky.core.config.SkyCorePaths;

// Spring Security
http.authorizeRequests().antMatchers(SkyCorePaths.PUBLIC_PATHS).permitAll();

// HandlerInterceptor
registry.addInterceptor(authInterceptor).excludePathPatterns(SkyCorePaths.PUBLIC_PATHS);
```

### 5. Nginx 反向代理（剥离前缀场景）

当主服务部署在类似 `http://host:10081/api/news/` 这样的反代路径下（Nginx `proxy_pass` 去掉了 `/api/news` 前缀转发到后端根路径）时：

- 页面内所有静态资源均使用相对路径 `webjars/sky-core/...`，元数据接口自动根据当前 `window.location.pathname` 推导前缀，无需额外配置即可正常加载样式、脚本并发起带前缀的调试请求。
- 访问页面时直接打开 `http://host:10081/api/news/swagger-ui.html` 即可。

### 6. 生产环境 JAR 保留 JavaDoc 注释

本地开发模式会自动读取 `src/main/java` 下的源码注释；如果需要打成 JAR 部署后依然显示中文注释，在业务项目的 `pom.xml` 中将 `.java` 文件一起打入资源目录：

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

## 对主服务的隔离与零开销说明

接入方最关心的是不拖慢启动、不与主业务冲突、不引发内存或异常问题，v2.0.1 在架构上做了以下约束：

- **零传递依赖**：已移除 `spring-boot-starter-thymeleaf`，不再给宿主注入模板引擎自动装配；全库无 `javax/jakarta.servlet` 和 `javax/jakarta.annotation` 导入，兼容 Spring Boot 2.x 与 3.x。
- **启动零开销、零代理**：
  - 使用显式 `@Import` 白名单注册 6 个核心类，取消 `@ComponentScan` 包扫描，启动阶段不做 Classpath 目录遍历。
  - 无 `@PostConstruct`、无静态块读文件、无启动期接口扫描。控制器通过 Spring 原生 `ObjectProvider` 按需获取下游 `@Lazy` 服务，启动阶段连 CGLIB 动态代理类都不生成。
  - 元数据、导出服务、HTML 模板、Logo 编码与 `SwaggerSpecBuilder` 全部首次访问时懒加载并缓存（双重检查锁防并发重复扫描）。
- **零冲突隔离**：
  - 全部 7 个 Spring 组件显式加 `skyCore*` 前缀名，避免与宿主 `WebConfig` 等常见类名撞名。
  - 通过 `Map<String, RequestMappingHandlerMapping>` 优先按名选取主映射器，宿主引入 Actuator、Spring Data REST 或 OpenFeign 时不会触发多 Bean 冲突。
  - 前端静态资源和 HTML 模板全部放在 `META-INF/sky-core/` 专属目录下，不占用也不暴露宿主 `classpath:/static/` 和 `classpath:/templates/`。
  - 发布的 JAR 已物理剔除 `SkyCoreApplication`、`DemoController` 和 `application.yml`，不会影响宿主 `@SpringBootTest`。
  - 非 Servlet Web 应用（如 WebFlux 或定时任务 Worker）或配置 `sky.core.enabled=false` 时直接跳过注册，容器内 0 Bean。
- **运行时安全与内存保护**：
  - 扫描接口参数时使用 `MethodParameter.clone()` 副本，不原地修改宿主 Spring MVC 内部状态；自动对 AOP/CGLIB 代理 Controller 脱壳。
  - 单接口反射扫描与 Spring 版本兼容层均使用 `catch (Throwable)` 兜底（覆盖 `NoSuchMethodError` 等 `Error`），单个异常接口跳过不影响其他接口与主业务；`DashboardExceptionHandler` 限定仅拦截 `com.sky.core` 包内异常。
  - 自动跳过 Hibernate/JaCoCo 等含 `$` 的字节码增强字段，以及 `org.springframework.*`、`java.util.concurrent.*`、`sun.*`、`org.hibernate.*`、`org.mybatis.*`、`io.netty.*`、`reactor.*` 等框架内部类（`ResponseEntity<T>` / `HttpEntity<T>` 自动解包 `T`）。
  - JavaDoc 源码缓存使用 `WeakHashMap`（弱键防 DevTools 热重启 Metaspace 泄漏）+ `SoftReference`（软值防堆 OOM）+ 单文件 512KB/5000 行上限；实体解析内置路径环检测 + 单接口字段上限（200）和模板节点上限（120）；`ApiMetadataService` 与 `SwaggerCompatController` 实现 `DisposableBean`，容器关闭或测试重建上下文时主动释放缓存。

---

## 对接常见问题排查

1. **打开 `/swagger-ui.html` 返回 401/403、跳登录页，或报“签名/加密校验失败”**
   主服务的鉴权拦截器、防重放或加解密过滤器拦截了文档路径。请按上文「安全白名单与加解密/防重放放行」把 6 个路径加入白名单（若只用 Swagger 兼容入口，至少需放行 `/swagger-ui.html`、`/swagger-resources/**`、`/webjars/sky-core/**`、`/v2/api-docs`）。
2. **通过 Nginx 反代访问（如 `/api/news/swagger-ui.html`）报 404 或页面空白无样式**
   确认 Nginx `location /api/news/` 的 `proxy_pass` 末尾带有 `/`（正确剥离前缀转发到后端），且浏览器访问地址完整带上反代前缀。若打开 F12 看到 `/webjars/sky-core/**` 返回 401/403，属于白名单未放行静态资源路径。
3. **主项目本身已有 Swagger / Knife4j，只想保留天枢独立页面**
   在 `application.yml` 中设置 `sky.core.swagger.enabled: false`。关闭后 `/swagger-ui.html`、`/v2/api-docs`、`/v3/api-docs`、`/swagger-resources/**` 及对应 CORS 规则全部不注册，改用 `/api-dashboard` 访问天枢页面即可。
4. **生产环境需要彻底关闭接口文档**
   在 `application-prod.yml` 中配置 `sky.core.enabled: false`。关闭后不注册任何控制器、服务或配置类，所有文档入口均不可访问。
5. **本地运行能看到中文注释，打包部署到服务器后只剩英文方法名和字段名**
   Java 字节码不包含 JavaDoc 注释。本地运行直接读 `src/main/java`，服务器跑 JAR 时需在业务项目 `pom.xml` 中配置 `<resources>` 把 `.java` 文件一起打进 JAR（见上文「生产环境 JAR 保留 JavaDoc 注释」）。
6. **新增了接口或改了注释，刷新页面后列表没变化**
   `spring.profiles.active=dev`（或 `development`）下默认不缓存；其他环境会缓存扫描结果以减少重复反射开销。点击页面顶部刷新按钮或请求一次 `GET /swagger-resources/sky-refresh` 即可立即重建缓存。

---

## 与传统 Swagger-UI 对比

| 对比项 | Swagger-UI（Springfox / Springdoc） | Sky Core v2.0.1 |
| :--- | :--- | :--- |
| 业务代码侵入 | 需要大量 `@Api` / `@ApiOperation` / `@Schema` 注解 | 不需要注解，直接解析标准 JavaDoc |
| 传递依赖 | 依赖链较重，容易和 Spring Boot / Guava 版本冲突 | 零传递依赖（仅 `provided` 的 `spring-boot-starter-web`） |
| 泛型与集合 | 复杂嵌套泛型常需额外注解辅助 | 自动展开多层嵌套泛型、父类泛型与 `List<DTO>` 请求/响应 |
| 外部平台兼容 | 原生支持 | 内置 `/v2/api-docs`、`/v3/api-docs`、`/swagger-resources`、`/swagger-ui.html` |
| Nginx 剥离前缀反代 | 静态资源常出现 404，需额外配置 | 相对路径 + 自动推导反代前缀，开箱可用 |
| 调试与导出 | 基础 Try it out，刷新丢参数 | 草稿持久化、环境绑定 Headers、Token 提取、cURL 粘贴、TS/Axios/Postman/全量 MD 导出 |
| 启动开销 | 启动期扫描接口构建文档树 | 启动零扫描、零 I/O，首次访问按需懒加载 |

---

## 更新与修复日志

### v2.0.1

**新增与架构优化**
- **移除 Thymeleaf 依赖**：改为原生 `ClassPathResource` 懒加载 HTML 模板，实现真正零传递依赖，同时移除 `javax.servlet` 导入，一套包兼容 Spring Boot 2.x 与 3.x。
- **零启动开销与分层重构**：将原 612 行控制器拆分为 `ApiDashboardController`（路由，采用 `ObjectProvider` 零 CGLIB 代理按需调用）、`ApiMetadataService`（`@Lazy` 数据采集与 DCL 缓存）、`MarkdownExportService`（`@Lazy` 文档渲染）和 `MethodParameterParser`（无状态参数解析）；`ApiDashboardConfig` 改为显式 `@Import` 消除启动期包扫描；移除静态块 Logo 读取与启动期重对象初始化。
- **宿主机深度隔离**：全部 7 个 Bean 显式命名 `skyCore*`；支持多 `RequestMappingHandlerMapping` 宿主；静态资源迁入 `META-INF/sky-core/`；打包剔除 `SkyCoreApplication`；增加非 Servlet 环境与开关门禁；`sky.core.swagger.enabled=false` 时彻底退让 `/swagger-ui.html` 及对应 CORS；单接口扫描与跨版本兼容层加 `Throwable` 舱壁、`MethodParameter.clone()` 副本只读、CGLIB 代理脱壳、过滤 ORM `$` 增强字段与底层框架类（`ResponseEntity` 自动解包）；源码缓存采用 `WeakHashMap` + `SoftReference` 防 Metaspace 与堆 OOM 并加 512KB 上限；实体解析加路径环检测及字段/节点数量熔断；实现 `DisposableBean` 在容器销毁时主动清理缓存。
- **深层 `List<Object>` 与请求参数递归展开**：嵌套解析深度提升至 8 且剥离 `List`/`Collection`/`Map`/`Optional` 外壳不消耗深度；支持沿 `getGenericSuperclass()` 绑定父类泛型实参；`@RequestBody DTO` / `@RequestBody List<DTO>` 及无注解业务 Query POJO 自动展开全部嵌套字段到请求参数文档，并识别 `@NotNull` / `@NotBlank` / `@NotEmpty` 必填标记。
- **反代与调试体验增强**：支持 Nginx 剥离前缀反代；按 `GET` / `POST` 区分协议并自动同步 JSON 与 Form；新增原生零依赖 JSON 实时语法高亮编辑器（行号槽、实时语法校验、一键格式化/压缩）、参数列头与内联元信息角标、参数/Header 行级启用开关、响应区「实际请求」透视面板与一键全屏放大、顶部多接口快捷标签栏、顶栏环境轻量速切浮层、侧边栏一键刷新、URL Hash 分享、响应关键词高亮、单击 JSON 值复制、`AbortController` 取消请求、粘贴 `curl` 自动回填、二进制/文件流预览下载、可拖拽分屏、导出全量 Markdown。

**问题修复**
- 修复后端无默认值参数拼接出 `|||` 导致 `POST /demo/login` 等接口参数丢失与字段文档列错位的问题。
- 修复 `Map<String, Object>` 默认示例生成空对象 `{}` 以及 JSON 切 Form 时丢失列头的问题。
- 修复文档表 5 列均分导致长泛型类型（如 `Map<String, Object>`）被截断显示不完整的问题。
- 修复 `highlightJson` 先转义 HTML 再做正则匹配导致 JSON 字符串/键名高亮失效及单击复制无响应的问题。
- 修复前端 ES 模块内部 `import` 版本号不统一导致 `sky-storage.js` 被重复加载多个实例的问题。
- 修复多视口 UI 变形：`1280×800` 响应区状态栏与搜索框重叠、`1024×768` 接口标题被挤压隐藏、`390×844` 移动端签名胶囊与弹窗按钮溢出、弹窗与主界面 `<select>` 文字垂直偏上、文档表长泛型胶囊折行错位。
- 修复刷新缓存时未同步清理 `JavaDocReader` 源码缓存，以及导出单接口 Markdown 遗漏请求体示例的问题。

### v2.0.0

- 重构前端为纯白分屏工作台（原生 ES Module + CSS，无前端构建依赖）。
- 新增零依赖 Swagger 2.0 兼容层（`/v2/api-docs`、`/v3/api-docs`、`/swagger-resources`、`/swagger-ui.html`）。
- 新增 `GenericTypeResolverUtils` 泛型解析与 `MultipartFile` 文件上传支持。
- 新增 Headers `KV/JSON` 切换与格式化、Token 提取、Axios/TypeScript/Postman v2.1 导出、收藏置顶、方法筛选、草稿持久化与历史过期清理。
- 新增 `SkyCorePaths` 白名单常量、`sky.core.enabled` 开关，打包剔除演示控制器与本地配置。

---

## 本地开发与构建

```bash
git clone https://github.com/anranyunxiaomo/sky-core.git
cd sky-core

# 启动本地服务并开启内置演示接口
mvn spring-boot:run -Dspring-boot.run.arguments="--sky.core.demo.enabled=true"

# 编译打包并安装到本地 Maven 仓库
mvn clean install -DskipTests
```

## 许可证

[Apache 2.0](LICENSE)
