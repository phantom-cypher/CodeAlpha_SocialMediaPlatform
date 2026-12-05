const { createApp } = require('./src/app');

const PORT = Number(process.env.PORT) || 3001;
const { app } = createApp();

app.listen(PORT, () => {
  console.log(`Kith Social running at http://localhost:${PORT}`);
});
