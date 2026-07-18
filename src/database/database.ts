import { Sequelize } from "sequelize";
import path from "path";

export const databasePath = process.env.MANAS_DATABASE_PATH || path.resolve("database.sqlite");

export const sequelize = new Sequelize({
    dialect: "sqlite",
    storage: databasePath,
    logging: false,
});
