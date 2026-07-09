const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
require('dotenv').config({ quiet: true });
const OpenAI = require('openai');

const pdfjsLib = require('pdfjs-dist');
pdfjsLib.GlobalWorkerOptions.workerSrc = false;

const app = express();
const port = process.env.PORT || 3000;

// ========== 打包后路径兼容（ASAR unpack） ==========
// 打包后文件在 app.asar 内，但 static 文件被 unpack 到 app.asar.unpacked/
const isPackaged = __dirname.endsWith('.asar');
function resolvePath(relativePath) {
  if (isPackaged) {
    return path.join(__dirname + '.unpacked', relativePath);
  }
  return path.join(__dirname, relativePath);
}

// ========== API 配置管理 ==========
// Electron 环境：使用 userData 目录（%APPDATA%），确保便携版关闭后配置不丢失
// 开发/网页模式：使用项目根目录
const configDir = process.env.USER_DATA_PATH || __dirname;
const CONFIG_FILE_FINAL = path.join(configDir, 'api-config.json');

function getConfigFilePath() {
  return CONFIG_FILE_FINAL;
}

// 默认配置（从环境变量读取，或使用 DeepSeek 默认值）
function getDefaultConfig() {
  return {
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    baseURL: process.env.API_BASE_URL || 'https://api.deepseek.com/v1',
    model: process.env.API_MODEL || 'deepseek-chat',
  };
}

// 从文件加载配置，文件不存在则用默认值
function loadConfig() {
  try {
    const configPath = getConfigFilePath();
    if (fs.existsSync(configPath)) {
      const saved = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      // 合并：文件中的值优先，缺失的用默认值补全
      const defaults = getDefaultConfig();
      return {
        apiKey: saved.apiKey || defaults.apiKey,
        baseURL: saved.baseURL || defaults.baseURL,
        model: saved.model || defaults.model,
      };
    }
  } catch (e) {
    console.error('读取 API 配置文件失败:', e.message);
  }
  return getDefaultConfig();
}

// 保存配置到文件
function saveConfig(config) {
  try {
    const configPath = getConfigFilePath();
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
  } catch (e) {
    console.error('保存 API 配置文件失败:', e.message);
  }
}

// 当前配置 & OpenAI 客户端（延迟创建，避免 API Key 为空时崩溃）
let apiConfig = loadConfig();
let openai = null;

function getOpenAI() {
  if (!openai) {
    if (!apiConfig.apiKey) {
      throw new Error('请先在 API 设置中配置 API Key');
    }
    openai = new OpenAI({
      apiKey: apiConfig.apiKey,
      baseURL: apiConfig.baseURL,
    });
  }
  return openai;
}

// 重建 OpenAI 客户端（配置变更时调用）
function rebuildOpenAI() {
  openai = null;
}

app.use(cors());
app.use(express.json());
app.use(express.static(resolvePath('public')));
// 提供本地 pdfjs-dist 文件（离线可用）
app.use('/pdfjs', express.static(resolvePath('node_modules/pdfjs-dist/build')));

const upload = multer({ storage: multer.memoryStorage() });

let fullPaperText = '';

// ========== API: 获取当前配置（API Key 脱敏） ==========
app.get('/api/config', (req, res) => {
  const maskedKey = apiConfig.apiKey
    ? apiConfig.apiKey.slice(0, 6) + '****' + apiConfig.apiKey.slice(-4)
    : '';
  res.json({
    success: true,
    config: {
      apiKey: maskedKey,
      baseURL: apiConfig.baseURL,
      model: apiConfig.model,
    },
  });
});

// ========== API: 更新配置 ==========
app.post('/api/config', (req, res) => {
  try {
    const { apiKey, baseURL, model } = req.body;

    if (!apiKey || !apiKey.trim()) {
      return res.status(400).json({ success: false, error: 'API Key 不能为空' });
    }
    if (!baseURL || !baseURL.trim()) {
      return res.status(400).json({ success: false, error: 'Base URL 不能为空' });
    }
    if (!model || !model.trim()) {
      return res.status(400).json({ success: false, error: '模型名称不能为空' });
    }

    // 更新配置：如果用户输入的不是脱敏后的 key，则使用新 key
    const isMaskedKey = apiKey.includes('****');
    if (isMaskedKey) {
      // 用户没改 key，保持原值
    } else {
      apiConfig.apiKey = apiKey.trim();
    }
    apiConfig.baseURL = baseURL.trim();
    apiConfig.model = model.trim();

    // 持久化保存
    saveConfig(apiConfig);

    // 重建 OpenAI 客户端
    rebuildOpenAI();

    console.log('API 配置已更新:', { baseURL: apiConfig.baseURL, model: apiConfig.model });
    res.json({ success: true, message: '配置已保存' });
  } catch (error) {
    console.error('更新配置失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 处理选中文字 ==========
app.post('/api/chat', async (req, res) => {
  try {
    const { messages } = req.body;
    const completion = await getOpenAI().chat.completions.create({
      model: apiConfig.model,
      messages,
      temperature: 0.3,
    });
    const reply = completion.choices[0].message.content;
    res.json({ success: true, reply });
  } catch (error) {
    console.error('DeepSeek API 调用失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 上传 PDF 并提取全文（双栏合并） ==========
app.post('/api/upload', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: '没有上传文件' });
    }

    const uint8Array = new Uint8Array(req.file.buffer);
    const loadingTask = pdfjsLib.getDocument({ data: uint8Array });
    const pdfDoc = await loadingTask.promise;
    let fullText = '';

    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const textContent = await page.getTextContent();
      const viewport = page.getViewport({ scale: 1 });

      const items = textContent.items.map(item => {
        const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
        return {
          text: item.str,
          x: tx[4],
          y: tx[5],
          width: item.width,
          height: item.height,
        };
      });

      const xValues = items.map(item => item.x);
      const minX = Math.min(...xValues);
      const maxX = Math.max(...xValues);
      const pageWidth = maxX - minX;
      const midX = minX + pageWidth / 2;

      const leftItems = items.filter(item => item.x < midX);
      const rightItems = items.filter(item => item.x >= midX);

      const isTwoColumn = leftItems.length > 0 && rightItems.length > 0 &&
        Math.abs(leftItems.length - rightItems.length) < Math.max(leftItems.length, rightItems.length) * 0.8;

      let pageText = '';

      if (isTwoColumn) {
        leftItems.sort((a, b) => b.y - a.y);
        rightItems.sort((a, b) => b.y - a.y);

        const tolerance = 5;
        let leftLines = groupItemsByLine(leftItems, tolerance);
        let rightLines = groupItemsByLine(rightItems, tolerance);

        const maxLines = Math.max(leftLines.length, rightLines.length);
        for (let j = 0; j < maxLines; j++) {
          if (j < leftLines.length) pageText += leftLines[j] + ' ';
          if (j < rightLines.length) pageText += rightLines[j] + ' ';
          pageText += '\n';
        }
      } else {
        items.sort((a, b) => {
          const yDiff = b.y - a.y;
          if (Math.abs(yDiff) > 5) return yDiff;
          return a.x - b.x;
        });
        pageText = items.map(item => item.text).join(' ') + '\n';
      }

      fullText += pageText + '\n';
    }

    fullPaperText = fullText;

    res.json({
      success: true,
      textLength: fullPaperText.length,
      preview: fullPaperText.slice(0, 200),
    });
  } catch (error) {
    console.error('PDF 文本提取失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ========== 基于整篇论文提问 ==========
app.post('/api/ask-full', async (req, res) => {
  try {
    const { question } = req.body;
    if (!fullPaperText) {
      return res.status(400).json({ success: false, error: '请先上传一篇论文 PDF' });
    }
    if (!question?.trim()) {
      return res.status(400).json({ success: false, error: '问题不能为空' });
    }

    const messages = [
      {
        role: 'system',
        content: `你是一个学术论文分析助手。请基于以下论文全文，用中文准确、详细地回答用户的问题。\n\n论文全文：\n"""\n${fullPaperText}\n"""`,
      },
      { role: 'user', content: question },
    ];

    const completion = await getOpenAI().chat.completions.create({
      model: apiConfig.model,
      messages,
      temperature: 0.3,
    });
    res.json({ success: true, reply: completion.choices[0].message.content });
  } catch (error) {
    console.error('全文提问失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 辅助函数
function groupItemsByLine(items, tolerance) {
  const lines = [];
  let currentLine = [];
  let currentY = null;

  for (const item of items) {
    if (currentY === null || Math.abs(item.y - currentY) <= tolerance) {
      currentLine.push(item);
    } else {
      currentLine.sort((a, b) => a.x - b.x);
      lines.push(currentLine.map(item => item.text).join(' '));
      currentLine = [item];
    }
    currentY = item.y;
  }

  if (currentLine.length > 0) {
    currentLine.sort((a, b) => a.x - b.x);
    lines.push(currentLine.map(item => item.text).join(' '));
  }

  return lines;
}

// 导出 app 供 Electron 使用
module.exports = app;

// 仅在直接运行时启动服务器（不是被 require 时）
if (require.main === module) {
  app.listen(port, () => {
    console.log(`服务已启动：http://localhost:${port}`);
  });
}