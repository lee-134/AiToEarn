# ConfigManagerDialog

全局配置管理弹框，由 `src/app/layout/Providers.tsx` 挂载，通过 `src/store/configManagerDialog.ts` 控制开关。

## 目录结构

| 目录/文件                                | 说明                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `index.tsx`                              | 弹框入口，负责服务切换、加载、校验、保存、重启、关闭确认与字段错误定位。   |
| `components/ConfigDialogHeader/`         | 头部：标题、服务状态、未保存变更数量、重启健康检查进度。                   |
| `components/ConfigOperationBar/`         | 校验 → 保存 → 重启 的步骤状态条，展示进行中、完成与失败提示。              |
| `components/ConfigDialogFooter/`         | 底部：操作提示、字段错误摘要与四个动作按钮。                               |
| `components/ConfigSectionNav/`           | 左侧分组导航，含关键字搜索、分组说明、字段数、未保存改动与「不推荐」标记。 |
| `components/ConfigFormPanel/`            | 右侧分组卡片滚动区，每个分组作为锚点供左侧目录联动。                       |
| `components/ConfigField/`                | 字段渲染入口，按值类型分发到基础控件、对象分组或数组分组。                 |
| `components/ConfigField/components/*`    | `PrimitiveField`、`ObjectField`、`ArrayField`、`FieldRow`、`FieldParts`。   |
| `components/ConfigJsonPanel/`            | JSON 模式编辑区，在可编辑文本域上叠加字段定位按钮与行级高亮。              |
| `hooks/useConfigSectionSpy.ts`           | 弹框内部滚动监听与分组高亮逻辑。                                           |
| `utils/configSections.ts`                | 分组定义、字段数量统计与按关键字过滤分组。                                 |
| `utils/configFieldMeta.ts`               | 字段标签、说明、单位、范围、枚举、必填、敏感字段与叶子字段统计工具。       |
| `utils/configValidation.ts`              | 本地校验（范围/必填）与后端 zod 错误路径解析。                             |
| `utils/configSearch.ts`                  | 关键字匹配与搜索结果裁剪。                                                 |
| `utils/configPath.ts`                    | 配置路径读写、稳定序列化和字段名格式化。                                   |
| `types/`                                 | 弹框内部类型。                                                             |

## 交互约定

- 只服务 layout 全局弹框，外部触发必须通过 `useConfigManagerDialogStore`，不要直接导入本目录组件。
- 顶部主切换用于选择 Server 服务或 AI 服务；存在未保存修改时禁用服务切换，避免丢失修改。
- 默认使用可视化表单；排查复杂配置时可切换到 JSON 模式，两种模式支持互相定位字段。
- 左侧搜索会同时过滤分组与字段，分组标题/说明命中时保留整组；无命中时展示空状态并提供清除入口。
- 窄屏（≤768px）隐藏左侧目录，改为搜索框 + 分组下拉，字段行变为单列（标签在上、控件在下）。
- 字段控件按类型渲染：
  - 布尔 → `Switch`，并在右侧展示启用状态。
  - 枚举（`environment`、`level`、`status` 等）→ `Select`，当前值不在选项内时回退为文本输入。
  - 数字 → `NumberInput`，带单位（`ms`/`MB`/`px` 等）与范围提示，越界在字段下方提示。
  - 敏感字段（`apiKey`/`secret`/`password`/`token` 等）→ 默认掩码，提供显示/隐藏与复制按钮。
  - 长文本 → 默认折叠为 3 行，可展开编辑。
- 字段左侧展示说明、原值（修改后）与必填星号；校验失败时错误定位到具体字段并滚动高亮。
- 顶部展示未保存变更数量，操作条展示校验/保存/重启的进行中与完成状态。
- 有未保存修改时关闭弹窗、重新加载配置都会二次确认；操作进行中不允许关闭弹窗。
- Server 服务已配置 `Relay 中转` 时，`渠道平台` 分组显示「不推荐」提示，引导优先通过 Relay 管理平台接入。
- 如果后端配置文件缺少 `relay` 节点，前端会补充可编辑占位；占位未修改时不会提交保存。
- 后端返回格式只作为数据解析来源，界面不展示 `yaml/json` 文件徽标。
