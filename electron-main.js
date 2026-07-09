const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');

// 将用户数据目录传给 server.js，确保配置持久化（便携版解压到临时目录）
process.env.USER_DATA_PATH = app.getPath('userData');

// 启动 Express 服务器
const serverApp = require('./server.js');
const port = process.env.PORT || 3000;
let server;

function startServer() {
  return new Promise((resolve, reject) => {
    try {
      server = serverApp.listen(port, () => {
        console.log(`服务已启动：http://localhost:${port}`);
        resolve();
      });
      server.on('error', (err) => {
        console.error('服务器启动失败:', err);
        reject(err);
      });
    } catch (err) {
      reject(err);
    }
  });
}

let mainWindow;

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: '论文AI助手',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(`http://localhost:${port}`);
  mainWindow.setMenuBarVisibility(false);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('页面加载失败:', errorCode, errorDescription);
  });
}

app.whenReady().then(async () => {
  try {
    await startServer();
    createWindow();
  } catch (err) {
    console.error('启动失败:', err);
    dialog.showErrorBox('启动失败', '无法启动服务器:\n' + (err.stack || err.message));
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (server) {
    server.close();
  }
});
