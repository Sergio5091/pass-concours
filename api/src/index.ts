// Point d'entrée du serveur Pass Concours
import { app } from './app';

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`✔ API Pass Concours sur http://localhost:${port}`));
