import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model } from "sequelize";
import { sequelize } from "../database/database.js";

export class PagamentoPedido extends Model<InferAttributes<PagamentoPedido>, InferCreationAttributes<PagamentoPedido>> {
    declare id: CreationOptional<number>;
    declare pedidoId: number;
    declare caixaId: CreationOptional<number | null>;
    declare valor: number;
    declare formaPagamento: "dinheiro" | "pix" | "cartao" | "nota";
    declare descricao: CreationOptional<string | null>;
    declare itens: CreationOptional<string | null>;
    declare data: CreationOptional<Date>;
}

PagamentoPedido.init({
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    pedidoId: { type: DataTypes.INTEGER, allowNull: false },
    caixaId: { type: DataTypes.INTEGER, allowNull: true },
    valor: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    formaPagamento: { type: DataTypes.ENUM("dinheiro", "pix", "cartao", "nota"), allowNull: false },
    descricao: { type: DataTypes.STRING, allowNull: true },
    itens: { type: DataTypes.TEXT, allowNull: true },
    data: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, {
    sequelize,
    modelName: "PagamentoPedido",
    tableName: "pagamentos_pedido",
    timestamps: false,
    indexes: [{ fields: ["caixaId"] }]
});
