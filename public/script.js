pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

let pdfDoc = null, pageNum = 1, totalPages = 1, currentScale = 1.5;

// DOM 元素
const fileInput = document.getElementById('file-input');
const canvas = document.getElementById('pdf-canvas');
const ctx = canvas.getContext('2d');
const textLayerDiv = document.getElementById('text-layer');
const selectedTextTextarea = document.getElementById('selected-text');
const translateBtn = document.getElementById('translate-btn');
const translationResult = document.getElementById('translation-result');
const askBtn = document.getElementById('ask-btn');
const questionInput = document.getElementById('question-input');
const qaResult = document.getElementById('qa-result');
const prevBtn = document.getElementById('prev-page');
const nextBtn = document.getElementById('next-page');
const pageInfoSpan = document.getElementById('page-info');
const fullPaperStatus = document.getElementById('full-paper-status');
const fullQuestionInput = document.getElementById('full-question-input');
const fullAskBtn = document.getElementById('full-ask-btn');
const fullQaResult = document.getElementById('full-qa-result');

// 分隔条和面板
const divider = document.getElementById('divider');
const pdfPanel = document.getElementById('pdf-panel');

// ---------- 1. 上传 PDF ----------
fileInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file || file.type !== 'application/pdf') return;

  const arrayBuffer = await file.arrayBuffer();
  pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  totalPages = pdfDoc.numPages;
  pageNum = 1;

  // 根据当前面板宽度计算合适的缩放比例
  const firstPage = await pdfDoc.getPage(1);
  const containerWidth = pdfPanel.clientWidth - 40;  // 左右各 20px 的 padding
  const defaultViewport = firstPage.getViewport({ scale: 1 });
  currentScale = containerWidth / defaultViewport.width;

  renderPage(pageNum);

  // 上传给后端提取全文
  fullPaperStatus.textContent = '正在提取论文全文...';
  try {
    const formData = new FormData();
    formData.append('pdf', file);
    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      fullPaperStatus.innerHTML = `✅ 论文全文已提取（约 ${data.textLength} 字符）<br>预览：${data.preview}...`;
    } else {
      fullPaperStatus.textContent = '❌ 全文提取失败: ' + data.error;
    }
  } catch (err) {
    fullPaperStatus.textContent = '❌ 全文提取出错: ' + err.message;
  }
});

// ---------- 2. 渲染页面 ----------
async function renderPage(num) {
  const page = await pdfDoc.getPage(num);
  const viewport = page.getViewport({ scale: currentScale });

  canvas.width = viewport.width;
  canvas.height = viewport.height;
  canvas.style.width = viewport.width + 'px';
  canvas.style.height = viewport.height + 'px';

  await page.render({ canvasContext: ctx, viewport }).promise;

  textLayerDiv.innerHTML = '';
  textLayerDiv.style.width = viewport.width + 'px';
  textLayerDiv.style.height = viewport.height + 'px';
  textLayerDiv.style.setProperty('--scale-factor', viewport.scale);

  const textContent = await page.getTextContent();
  await pdfjsLib.renderTextLayer({
    textContentSource: textContent,
    container: textLayerDiv,
    viewport: viewport,
  });

  pageInfoSpan.textContent = `第 ${num} 页 / 共 ${totalPages} 页`;
}

// ---------- 3. 翻页 ----------
prevBtn.onclick = () => {
  if (pageNum <= 1) return;
  pageNum--;
  renderPage(pageNum);
};
nextBtn.onclick = () => {
  if (pageNum >= totalPages) return;
  pageNum++;
  renderPage(pageNum);
};

// ---------- 4. 选中文字（可编辑） ----------
function getSelectedText() {
  return selectedTextTextarea.value.trim();
}

document.addEventListener('mouseup', (e) => {
  if (e.target === selectedTextTextarea || selectedTextTextarea.contains(e.target)) return;
  const selection = window.getSelection().toString().trim();
  if (selection) {
    selectedTextTextarea.value = selection;
  }
});

// ---------- 5. 调用后端 AI ----------
async function callAI(messages) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
  return data.reply;
}

// ---------- 6. 翻译 ----------
translateBtn.onclick = async () => {
  const text = getSelectedText();
  if (!text) return alert('请先选中一段文字或输入文本');
  translationResult.textContent = '翻译中...';
  try {
    const reply = await callAI([
      { role: 'system', content: '你是一个学术翻译助手。请将用户输入的英文翻译成准确、通顺的中文，保留专业术语。' },
      { role: 'user', content: text },
    ]);
    translationResult.textContent = reply;
  } catch (err) {
    translationResult.textContent = '翻译失败：' + err.message;
  }
};

// ---------- 7. 基于选中提问 ----------
askBtn.onclick = async () => {
  const text = getSelectedText();
  const question = questionInput.value.trim();
  if (!text) return alert('请先选中一段文字或输入文本');
  if (!question) return alert('请输入你的问题');
  qaResult.textContent = '思考中...';
  try {
    const reply = await callAI([
      { role: 'system', content: '你是一个学术论文解读助手。请基于用户提供的论文片段回答后续问题。' },
      { role: 'user', content: `以下是从论文中选中的内容：\n"""\n${text}\n"""\n\n我的问题是：${question}` },
    ]);
    qaResult.textContent = reply;
  } catch (err) {
    qaResult.textContent = '提问失败：' + err.message;
  }
};

// ---------- 8. 全文提问 ----------
fullAskBtn.onclick = async () => {
  const question = fullQuestionInput.value.trim();
  if (!question) return alert('请输入你的问题');
  fullQaResult.textContent = '正在分析整篇论文，请稍候...';
  try {
    const res = await fetch('/api/ask-full', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
    const data = await res.json();
    if (data.success) fullQaResult.textContent = data.reply;
    else fullQaResult.textContent = '提问失败：' + data.error;
  } catch (err) {
    fullQaResult.textContent = '请求出错：' + err.message;
  }
};

// ========== 9. 拖拽调节左右区域大小 ==========
let isDragging = false;

divider.addEventListener('mousedown', (e) => {
  isDragging = true;
  divider.classList.add('active');
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
  e.preventDefault();
});

document.addEventListener('mousemove', (e) => {
  if (!isDragging) return;

  const appRect = document.getElementById('app').getBoundingClientRect();
  const newWidth = e.clientX - appRect.left;

  // 限制最小/最大宽度，避免功能区被挤没
  if (newWidth >= 300 && newWidth <= appRect.width - 300) {
    pdfPanel.style.width = newWidth + 'px';
  }
});

document.addEventListener('mouseup', async () => {
  if (!isDragging) return;
  isDragging = false;
  divider.classList.remove('active');
  document.body.style.cursor = '';
  document.body.style.userSelect = '';

  // 拖拽结束后重新渲染当前页，适配新宽度（使用 pdfPanel 的宽度）
  if (pdfDoc) {
    // 让浏览器有时间完成布局再读取宽度
    requestAnimationFrame(async () => {
      const containerWidth = pdfPanel.clientWidth - 40;  // 减去 padding
      const page = await pdfDoc.getPage(pageNum);
      const defaultViewport = page.getViewport({ scale: 1 });
      currentScale = containerWidth / defaultViewport.width;
      renderPage(pageNum);
    });
  }
});