
import "dotenv/config";
import app from "./app.js";

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "hiring"
  });
});


const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`Hiring API running on port ${port}`);
});
