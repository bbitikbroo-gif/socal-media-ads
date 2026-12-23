import { app } from './app.js';
const port = Number(process.env.PORT) || 3000;
app.listen(port, '0.0.0.0', () => console.log(`ARe TITAN X listening on ${port}`));
