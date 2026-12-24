import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard, UserId } from "../../core/auth/session.guard";
import {
  financeIdSchema,
  type LabelQuery,
  type SummaryQuery,
  summaryQuerySchema,
  labelQuerySchema,
  type TransactionInput,
  type TransactionQuery,
  transactionQuerySchema,
  transactionSchema,
  type TransferInput,
  transferSchema,
  type WalletInput,
  type WalletOrder,
  walletOrderSchema,
  walletSchema,
} from "./finance-tracker.contract";
import { FinanceTrackerService } from "./finance-tracker.service";

@Controller("finance-tracker")
@UseGuards(SessionGuard)
export class FinanceTrackerController {
  constructor(private readonly finance: FinanceTrackerService) {}

  @Get()
  getOverview(@UserId() userId: string) {
    return this.finance.getOverview(userId);
  }

  @Get("summary")
  getSummary(
    @UserId() userId: string,
    @Query({ schema: summaryQuerySchema }) query: SummaryQuery,
  ) {
    return this.finance.getSummary(userId, query);
  }

  @Post("wallets")
  createWallet(
    @UserId() userId: string,
    @Body({ schema: walletSchema }) input: WalletInput,
  ) {
    return this.finance.createWallet(userId, input);
  }

  @Put("wallets/order")
  @HttpCode(204)
  reorderWallets(
    @UserId() userId: string,
    @Body({ schema: walletOrderSchema }) input: WalletOrder,
  ) {
    return this.finance.reorderWallets(userId, input.ids);
  }

  @Put("wallets/:id")
  updateWallet(
    @UserId() userId: string,
    @Param("id", { schema: financeIdSchema }) id: string,
    @Body({ schema: walletSchema }) input: WalletInput,
  ) {
    return this.finance.updateWallet(userId, id, input);
  }

  @Delete("wallets/:id")
  @HttpCode(204)
  deleteWallet(
    @UserId() userId: string,
    @Param("id", { schema: financeIdSchema }) id: string,
  ) {
    return this.finance.deleteWallet(userId, id);
  }

  @Get("transactions")
  listTransactions(
    @UserId() userId: string,
    @Query({ schema: transactionQuerySchema }) query: TransactionQuery,
  ) {
    return this.finance.listTransactions(userId, query);
  }

  @Post("transactions")
  createTransaction(
    @UserId() userId: string,
    @Body({ schema: transactionSchema }) input: TransactionInput,
  ) {
    return this.finance.saveTransaction(userId, input);
  }

  @Post("transfers")
  createTransfer(
    @UserId() userId: string,
    @Body({ schema: transferSchema }) input: TransferInput,
  ) {
    return this.finance.createTransfer(userId, input);
  }

  @Put("transactions/:id")
  updateTransaction(
    @UserId() userId: string,
    @Param("id", { schema: financeIdSchema }) id: string,
    @Body({ schema: transactionSchema }) input: TransactionInput,
  ) {
    return this.finance.saveTransaction(userId, input, id);
  }

  @Delete("transactions/:id")
  @HttpCode(204)
  deleteTransaction(
    @UserId() userId: string,
    @Param("id", { schema: financeIdSchema }) id: string,
  ) {
    return this.finance.deleteTransaction(userId, id);
  }

  @Get("labels")
  listLabels(
    @UserId() userId: string,
    @Query({ schema: labelQuerySchema }) query: LabelQuery,
  ) {
    return this.finance.listLabels(userId, query);
  }
}
