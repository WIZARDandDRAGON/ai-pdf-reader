const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
require('dotenv').config();
const OpenAI = require('openai');

const pdfjsLib = require('pdfjs-dist');
pdfjsLib.GlobalWorkerOptions.workerSrc = false;

const app = express();
const port = 3000;

const openai = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: 'https://api.deepseek.com/v1',
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({ storage: multer.memoryStorage() });

let fullPaperText = '';

// ========== 处理选中文字 ==========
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

app.listen(port, () => {
  console.log(`服务已启动：http://localhost:${port}`);
});