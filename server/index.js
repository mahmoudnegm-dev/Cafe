'use strict';

const { createApp } = require('./app');

const port = Number(process.env.PORT) || 3000;
const app = createApp();

app.listen(port, () => {
  console.log('Fresh Coffee is running at http://localhost:' + port);
  if (app.locals.createdAdmin) {
    console.log(
      'Admin account created: ' + app.locals.createdAdmin.username +
      ' / ' + app.locals.createdAdmin.password + '  (change it in .env before going live)'
    );
  }
});
