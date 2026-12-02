import  express  from "express";
import cvSrouter from "./modules/cvs/cv-routes.js";
import { errorHandler } from "./middleware/error-handler.js";
import applicationRouter  from "./modules/applications/application-routes.js";


const app = express()

app.use(express.json())

app.use("/api/cvs"  ,cvSrouter)
app.use("/api/applications" , applicationRouter)
app.use(errorHandler)

export default app