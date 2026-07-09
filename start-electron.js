// 启动脚本：清除 VS Code 终端中继承的 ELECTRON_RUN_AS_NODE 变量
// VS Code 本身是 Electron 应用，其终端会设置此变量，导致 Electron 无法正常初始化
delete process.env.ELECTRON_RUN_AS_NODE;

const { spawn } = require('child_process');
const electronPath = require('electron');

const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: undefined,
  },
});

child.on('close', (code) => {
  process.exit(code);
});
