const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.whenReady().then(async () => { const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } }); await w.loadFile('page.html');
  console.log('RESULT', process.platform, 'Electron', JSON.stringify(await w.webContents.executeJavaScript('probe()', true))); app.exit(0); });
setTimeout(() => { console.log('RESULT Electron timed out'); app.exit(1); }, 40000);
