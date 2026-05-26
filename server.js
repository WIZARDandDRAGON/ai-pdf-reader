const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
require('dotenv').config();
const OpenAI = require('openai');

// 导入 pdfjs-dist（无需指定 legacy 路径）
const pdfjsLib = require('pdfjs-dist');
pdfjsLib.GlobalWorkerOptions.workerSrc = false; // Node 端不需要 worker

const app = express();
const port = 3000;

// 初始化 DeepSeek 客户端
const openai = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: 'https://api.deepseek.com/v1',
});

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 配置文件上传（存内存）
const upload = multer({ storage: multer.memoryStorage() });

// 全局变量：保存最新上传的论文全文
let fullPaperText = '';

// ========== 处理选中文字（翻译/提问） ==========
app.post('/api/chat', async (req, res) => {
  try {
    const { messages } = req.body;
    const completion = await openai.chat.completions.create({
      model: 'deepseek-chat',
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

// ========== 上传 PDF 并提取全文 ==========
app.post('/api/upload', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: '没有上传文件' });
    }

    // 将 Buffer 转换为 Uint8Array
    const uint8Array = new Uint8Array(req.file.buffer);
    const loadingTask = pdfjsLib.getDocument({ data: uint8Array });
    const pdfDoc = await loadingTask.promise;
    let fullText = '';

    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map(item => item.str).join(' ');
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

    const completion = await openai.chat.completions.create({
      model: 'deepseek-chat',
      messages,
      temperature: 0.3,
    });
    res.json({ success: true, reply: completion.choices[0].message.content });
  } catch (error) {
    console.error('全文提问失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.listen(port, () => {
  console.log(`服务已启动：http://localhost:${port}`);
});