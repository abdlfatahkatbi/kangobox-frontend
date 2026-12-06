// سيرفر ملفات: يقرأ PORT و API_URL من متغيرات البيئة (Railway بيعطيك PORT تلقائياً)
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 5173;
const API_URL = process.env.API_URL || 'http://localhost:3000/api/v1';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const files = ['index.html', 'styles.css', 'api.js', 'app.js'];
http.createServer((req, res) => {
  const name = path.basename(req.url.split('?')[0]);
  if (name === 'config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    return res.end(`window.KGB_API = ${JSON.stringify(API_URL)};`);
  }
  const file = files.includes(name) ? name : 'index.html'; // يشمل /reset-password
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] + '; charset=utf-8' });
  fs.createReadStream(path.join(__dirname, file)).pipe(res);
}).listen(PORT, '0.0.0.0', () => console.log('listening on ' + PORT));
