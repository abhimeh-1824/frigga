import express from "express";

const app = express();

app.get("/PING", (req, res) => {
  try{
    res.status(200).send("PONG");
  }catch(err){
    res.status(500).send("Error: " + err?.message);
  }
});

app.listen(3000, () => {
  console.log("Server is running on port 3000");
})