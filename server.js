var http = require('http');
var fs = require('fs');
var path = require('path');

http.createServer(function (req, res) {
  var pathname = new URL(req.url, 'http://localhost').pathname;
  var filePath = '.' + pathname;
  if (filePath === './') filePath = './index.html';

  var extname = path.extname(filePath);
  var contentType = 'text/html';
  if (extname === '.js') contentType = 'text/javascript';
  else if (extname === '.css') contentType = 'text/css';
  else if (extname === '.json') contentType = 'application/json';
  else if (extname === '.png') contentType = 'image/png';
  else if (extname === '.jpg') contentType = 'image/jpg';
  else if (extname === '.svg') contentType = 'image/svg+xml';

  fs.readFile(filePath, function(error, content) {
    if (error) {
      res.writeHead(500);
      res.end('Error: ' + error.code + ' ..\n');
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
}).listen(8080);

console.log('Server running at http://localhost:8080/');
