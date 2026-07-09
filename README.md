# 论文AI助手
仓库地址：https://github.com/WIZARDandDRAGON/ai-pdf-reader

一个基于 Electron 的桌面应用，集 PDF 阅读与 AI 辅助功能于一体，帮助研究者高效阅读和分析学术论文。

## 功能特性

- **📄 PDF 阅读** — 支持上传并渲染 PDF，自动适配页面宽度
- **📝 文字选中** — 在 PDF 上直接选中文字，自动填入编辑区
- **🌐 学术翻译** — 将选中的英文内容翻译为通顺的中文
- **💬 片段问答** — 基于选中的论文片段向 AI 提问
- **📚 全文问答** — 上传 PDF 后自动提取全文，支持针对整篇论文提问
- **📐 双栏识别** — 自动检测双栏排版论文，按正确顺序合并文本
- **📏 可拖拽面板** — 拖拽分隔条自由调整 PDF 视图与操作面板的大小
- **⚙️ 灵活配置** — 支持自定义 API Key、Base URL 和模型名称，兼容 OpenAI / DeepSeek 等接口

## 截图（功能展示）

```
┌──────────────────────┬─────────────────────────┐
│                      │  ⚙️ API 设置             │
│                      │  ─────────────────────  │
│     PDF 阅读区        │  选中的文字（可编辑）     │
│                      │  [翻译成中文]            │
│                      │  翻译结果...             │
│                      │  ─────────────────────  │
│                      │  基于选中内容提问         │
│                      │  [提问]                  │
│                      │  回答...                 │
│                      │  ─────────────────────  │
│                      │  基于整篇论文提问         │
│                      │  [全文提问]              │
│                      │  回答...                 │
└──────────────────────┴─────────────────────────┘
```
![alt text](0870db879d4be978fe839b690520b6bf.png)
![alt text](8c6dcb036a397d968629909cd447d7e2.png)

## 快速开始

### 环境要求

- [Node.js](https://nodejs.org/) >= 18
- Windows 10/11（桌面版仅支持 Windows）

### 安装

```bash
# 克隆项目
git clone <repo-url>
cd ai-pdf-reader

# 安装依赖
npm install
```

### 配置 API Key

**方式一：环境变量（开发模式）**

复制 `.env.example` 为 `.env`，填入你的 API Key：

```env
DEEPSEEK_API_KEY=sk-your-key-here
```

**方式二：应用内配置（推荐）**

启动应用后，在右侧面板的 **⚙️ API 设置** 中直接填写，配置会自动持久化保存。

> 支持任意兼容 OpenAI 接口的服务，如 DeepSeek、OpenAI、Ollama 等。

### 运行

```bash
# 桌面应用模式（Electron 窗口）
npm start

# 网页模式（浏览器访问 http://localhost:3000）
npm run server
```

### 打包为 EXE

```bash
# 生成便携版 EXE（单文件，约 100 MB）
npm run build

# 生成安装包（NSIS 安装程序）
npm run build:installer
```

打包产物位于 `release/` 目录。

## 技术栈

| 层级 | 技术 |
|------|------|
| 桌面框架 | Electron 43 |
| 后端 | Express 5 |
| 前端 | 原生 HTML / CSS / JavaScript |
| PDF 渲染 | PDF.js 3.11 |
| AI 接口 | OpenAI SDK v6（兼容 DeepSeek 等） |
| 打包 | electron-builder 26 |

## 项目结构

```
ai-pdf-reader/
├── electron-main.js      # Electron 主进程
├── start-electron.js     # 开发模式启动器（清除 ELECTRON_RUN_AS_NODE）
├── server.js             # Express 后端（AI 接口、PDF 文本提取）
├── package.json          # 项目配置与打包参数
├── .env.example          # 环境变量模板
├── public/               # 前端静态文件
│   ├── index.html        # 主页面
│   ├── script.js         # 前端交互逻辑
│   └── style.css         # 样式
└── release/              # 打包产物（gitignore）
    └── 论文AI助手-1.0.0-portable.exe
```

## API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/config` | 获取当前 API 配置（Key 脱敏） |
| `POST` | `/api/config` | 更新 API 配置 |
| `POST` | `/api/chat` | 通用 AI 对话（翻译、片段问答） |
| `POST` | `/api/upload` | 上传 PDF 并提取全文 |
| `POST` | `/api/ask-full` | 基于整篇论文提问 |

## 常见问题

### Q: 启动 EXE 后窗口空白或闪退？

检查 `release/win-unpacked/resources/app-debug.log`，最常见的原因是 API Key 未配置。双击打开后先在设置中填入有效的 API Key。

### Q: 支持哪些 AI 服务？

任何兼容 OpenAI Chat Completions 接口的服务均可使用：

| 服务 | Base URL | 示例模型 |
|------|----------|----------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o` |
| Ollama（本地） | `http://localhost:11434/v1` | `llama3` |

### Q: 开发模式下 `npm start` 报错？

确保已正确安装依赖（`npm install`），且 `.env` 文件存在并配置了有效的 `DEEPSEEK_API_KEY`。

## License

ISC
