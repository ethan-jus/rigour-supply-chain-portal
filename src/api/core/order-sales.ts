import { apiClient } from './client'

export interface OrderPage<T> {
  total: number
  begin: number
  step: number
  items: T[]
}

export interface SalesOrderQuery {
  begin: number
  step: number
  orderNo?: string
  sourceOrderNo?: string
  sourceStatusCode?: string
  dataQualityStatusCode?: string
  customerName?: string
  contactPhone?: string
  regionCode?: string
  ownerSalesUserId?: string
  ownerEmployeeCode?: string
  orderStatusCode?: string
  paymentStatusCode?: string
  outboundStatusCode?: string
  orderDateFrom?: string
  orderDateTo?: string
  productId?: string | number
  productVariantId?: string | number
  productCodeSnapshot?: string
  skuCodeSnapshot?: string
  productNameSnapshot?: string
  specificationSnapshot?: string
}

export interface SalesOrderLineCommand {
  sourceLineId?: string | null
  productId?: string | number | null
  productVariantId?: string | number | null
  productCodeSnapshot?: string | null
  skuCodeSnapshot?: string | null
  productNameSnapshot?: string | null
  specificationSnapshot?: string | null
  unitCode?: string | null
  quantity: number
  unitPrice: number
  discountRate?: number | null
  discountAmount?: number | null
  remark?: string | null
}

export interface SalesOrderCommand {
  customerId?: string | number | null
  sourceSystemCode?: string | null
  sourceOrderNo?: string | null
  sourceStatusCode?: string | null
  sourceCreatorId?: string | null
  sourceCreatorStaffCode?: string | null
  sourceCreatorName?: string | null
  customerCodeSnapshot?: string | null
  customerNameSnapshot?: string | null
  contactNameSnapshot?: string | null
  contactPhoneSnapshot?: string | null
  regionCode?: string | null
  ownerSalesUserId?: string | null
  ownerSalesName?: string | null
  ownerEmployeeCode?: string | null
  ownerEmployeeNameSnapshot?: string | null
  orderDate?: string | null
  orderTypeCode?: string | null
  paymentMethodCode?: string | null
  paymentVoucherKeys?: string[]
  discountRate?: number | null
  discountAmount?: number | null
  remark?: string | null
  lines: SalesOrderLineCommand[]
  submit?: boolean
  revision?: number | null
}

export interface SalesOrderSummary {
  id: string
  orderNo: string
  sourceSystemCode: string | null
  sourceOrderNo: string | null
  sourceStatusCode: string | null
  sourceCreatorId: string | null
  sourceCreatorStaffCode: string | null
  sourceCreatorName: string | null
  dataQualityStatusCode: string | null
  dataQualityMessage: string | null
  customerId: string | null
  customerNameSnapshot: string | null
  contactPhoneSnapshot: string | null
  regionCode: string | null
  regionName: string | null
  ownerSalesUserId: string | null
  ownerSalesName: string | null
  ownerEmployeeCode: string | null
  ownerEmployeeNameSnapshot: string | null
  orderDate: string
  paymentTime: string | null
  shipmentTime: string | null
  shipmentStatusCode: string | null
  orderStatusCode: string
  paymentStatusCode: string
  outboundStatusCode: string
  totalQuantity: number
  originalAmount: number | null
  discountAmount: number | null
  payableAmount: number
  paidAmount: number
  unpaidAmount: number
  revision: number
  updatedTime: string
}

export interface SalesOrderTotals {
  total: number
  totalQuantity: number
  originalAmount: number
  discountAmount: number
  payableAmount: number
  paidAmount: number
  unpaidAmount: number
}

export interface SalesOrderLineView {
  sourceLineId?: string | null
  id: string
  lineNo: number
  productId: string | null
  productVariantId: string | null
  productCodeSnapshot: string | null
  skuCodeSnapshot: string | null
  productNameSnapshot: string | null
  specificationSnapshot: string | null
  unitCode: string | null
  quantity: number
  unitPrice: number
  discountRate: number | null
  discountAmount: number
  lineAmount: number
  remark: string | null
}

export interface SalesOrderDetail extends SalesOrderSummary {
  storeId?: string | null
  storeName?: string | null
  customerCodeSnapshot: string | null
  contactNameSnapshot: string | null
  orderTypeCode: string | null
  paymentMethodCode: string | null
  paymentVoucherKeys: string[]
  paymentAttachments: FundDocumentAttachment[]
  originalAmount: number
  discountRate: number | null
  discountAmount: number
  remark: string | null
  createdBy: string | null
  createdTime: string
  updatedBy: string | null
  lines: SalesOrderLineView[]
}

export interface SalesOrderStockOutCommand {
  warehouseId: string | number
  stockOutTime?: string | null
  remark?: string | null
  revision: number
}

export interface SalesOrderStockOutResult {
  stockOutOrderId: string
  stockOutNo: string
  stockOutTime: string
  salesOrder: SalesOrderDetail
}

export interface SalesShipmentQuery {
  begin: number
  step: number
  shipmentNo?: string
  salesOrderNo?: string
  customerName?: string
  trackingNo?: string
  shipmentStatusCode?: string
  shipTimeFrom?: string
  shipTimeTo?: string
}

export interface SalesShipmentSummary {
  id: string
  shipmentNo: string
  connectorId: string | null
  sourceSystemCode: string | null
  sourceDocumentNo: string | null
  salesOrderId: string | null
  salesOrderNoSnapshot: string | null
  customerId: string | null
  customerCodeSnapshot: string | null
  customerNameSnapshot: string | null
  contactPhoneSnapshot: string | null
  regionCode: string | null
  ownerEmployeeCode: string | null
  warehouseId: string | null
  stockOutOrderId: string | null
  stockOutNo: string | null
  shipmentStatusCode: string
  logisticsCompany: string | null
  trackingNo: string | null
  shipTime: string | null
  totalQuantity: number
  revision: number
  updatedTime: string
  sourceWarehouseName?: string | null
  stockOutTime?: string | null
}

export interface SalesShipmentLineView {
  id: string
  salesOrderLineId: string | null
  lineNo: number
  productId: string | null
  productVariantId: string | null
  productCodeSnapshot: string | null
  skuCodeSnapshot: string | null
  productNameSnapshot: string | null
  specificationSnapshot: string | null
  unitCode: string | null
  shippedQuantity: number
  remark: string | null
}

export interface SalesShipmentDetail extends SalesShipmentSummary {
  remark: string | null
  createdBy: string | null
  createdTime: string
  updatedBy: string | null
  lines: SalesShipmentLineView[]
}

export interface SalesPaymentQuery {
  begin: number
  step: number
  paymentNo?: string
  salesOrderNo?: string
  sourceDocumentNo?: string
  customerName?: string
  collectorStaffCode?: string
  paymentMethodCode?: string
  paymentTimeFrom?: string
  paymentTimeTo?: string
}

export interface SalesPaymentSummary {
  id: string
  paymentNo: string
  connectorId: string | null
  sourceSystemCode: string | null
  sourceDocumentNo: string | null
  orderId: string
  salesOrderNoSnapshot: string | null
  customerId: string | null
  customerCodeSnapshot: string | null
  customerNameSnapshot: string | null
  collectorStaffCode: string | null
  collectorNameSnapshot: string | null
  paymentTime: string
  paymentMethodCode: string | null
  paidAmount: number
  revision: number
  updatedTime: string
}

export interface SalesPaymentDetail extends SalesPaymentSummary {
  voucherKeys: string[]
  attachments: FundDocumentAttachment[]
  remark: string | null
  createdBy: string | null
  createdTime: string
  updatedBy: string | null
}

export interface SalesRefundQuery {
  begin: number
  step: number
  refundNo?: string
  salesOrderNo?: string
  customerName?: string
  refundStaffCode?: string
  refundMethodCode?: string
  refundStatusCode?: string
  refundTimeFrom?: string
  refundTimeTo?: string
}

export interface SalesRefundSummary {
  id: string
  refundNo: string
  orderId: string
  salesOrderNoSnapshot: string | null
  customerId: string | null
  customerCodeSnapshot: string | null
  customerNameSnapshot: string | null
  refundStaffCode: string | null
  refundStaffNameSnapshot: string | null
  refundTime: string
  refundMethodCode: string | null
  refundStatusCode: string
  refundAmount: number
  revision: number
  updatedTime: string
}

export interface SalesRefundDetail extends SalesRefundSummary {
  voucherKeys: string[]
  remark: string | null
  createdBy: string | null
  createdTime: string
  updatedBy: string | null
}

export interface FundDocumentQuery {
  begin: number
  step: number
  keyword?: string
  directionCode?: string
  documentNo?: string
  sourceDocumentNo?: string
  salesOrderNo?: string
  sourceOrderNo?: string
  paymentSerialNo?: string
  counterpartyName?: string
  handlerStaffCode?: string
  settlementMethodCode?: string
  businessTypeCode?: string
  documentStatusCode?: string
  occurredTimeFrom?: string
  occurredTimeTo?: string
}

export interface FundDocumentSummary {
  id: string
  documentNo: string
  connectorId: string | null
  sourceSystemCode: string | null
  directionCode: string
  relatedOrderId: string | null
  salesOrderNoSnapshot: string | null
  customerId: string | null
  customerCodeSnapshot: string | null
  customerNameSnapshot: string | null
  counterpartyTypeCode: string | null
  counterpartyCodeSnapshot: string | null
  counterpartyNameSnapshot: string | null
  handlerStaffCode: string | null
  handlerStaffNameSnapshot: string | null
  occurredTime: string
  settlementMethodCode: string | null
  businessTypeCode: string | null
  documentStatusCode: string
  amount: number
  sourceDocumentNo: string | null
  sourceOrderNo: string | null
  paymentSerialNo: string | null
  bankAccountName: string | null
  bankName: string | null
  bankAccountNo: string | null
  submittedAt: string | null
  confirmedAt: string | null
  sourceAttachmentKeys: string[]
  revision: number
  updatedTime: string
}

export interface FundDocumentAttachment {
  objectKey: string
  fileName: string | null
  url: string | null
}

export interface FundDocumentDetail extends FundDocumentSummary {
  voucherKeys: string[]
  attachments: FundDocumentAttachment[]
  remark: string | null
  createdBy: string | null
  createdTime: string
  updatedBy: string | null
}

const ORDER_BASE_PATH = '/orders/sales'
const ORDER_SHIPMENT_BASE_PATH = '/orders/sales-shipments'
const ORDER_PAYMENT_BASE_PATH = '/orders/sales-payments'
const ORDER_REFUND_BASE_PATH = '/orders/sales-refunds'
const ORDER_FUND_DOCUMENT_BASE_PATH = '/orders/fund-documents'
const options = { stayOnUnauthorized: true }

export const getSalesOrders = (params: SalesOrderQuery) =>
  apiClient.get<OrderPage<SalesOrderSummary>>(ORDER_BASE_PATH, { params, ...options })

export const getSalesOrderTotals = (params: SalesOrderQuery) =>
  apiClient.get<SalesOrderTotals>(`${ORDER_BASE_PATH}/totals`, { params, ...options })

export const getRegisterOrderDetail = (page: 'orders' | 'lines', id: string | number) =>
  apiClient.get<SalesOrderDetail>(`/orders/register/${page}/detail/${encodeURIComponent(String(id))}`, options)

export const getSalesOrder = (id: string | number) =>
  apiClient.get<SalesOrderDetail>(`${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}`, options)

export const createSalesOrder = (command: SalesOrderCommand) =>
  apiClient.post<SalesOrderDetail>(ORDER_BASE_PATH, command, options)

export const updateSalesOrder = (id: string | number, command: SalesOrderCommand) =>
  apiClient.put<SalesOrderDetail>(
    `${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}`,
    command,
    options,
  )

export const submitSalesOrder = (id: string | number, revision: number) =>
  apiClient.post<SalesOrderDetail>(
    `${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}/submissions`,
    null,
    {
      params: { revision },
      ...options,
    },
  )

export const cancelSalesOrder = (id: string | number, revision: number) =>
  apiClient.post<SalesOrderDetail>(
    `${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}/cancellations`,
    null,
    {
      params: { revision },
      ...options,
    },
  )

export const confirmSalesOrderStockOut = (
  id: string | number,
  command: SalesOrderStockOutCommand,
) =>
  apiClient.post<SalesOrderStockOutResult>(
    `${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}/stock-out-confirmations`,
    command,
    options,
  )

export const deleteSalesOrder = (id: string | number, revision: number) =>
  apiClient.delete<void>(`${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}`, {
    params: { revision },
    ...options,
  })

export const getSalesShipments = (params: SalesShipmentQuery) =>
  apiClient.get<OrderPage<SalesShipmentSummary>>(ORDER_SHIPMENT_BASE_PATH, { params, ...options })

export const getSalesShipment = (id: string | number) =>
  apiClient.get<SalesShipmentDetail>(
    `${ORDER_SHIPMENT_BASE_PATH}/${encodeURIComponent(String(id))}`,
    options,
  )

export interface SalesShipmentLogisticsEdit {
  revision: number
  carrierCode?: string
  trackingNo?: string
  shipTime?: string
  remark?: string
}

export const updateSalesShipmentLogistics = (
  id: string | number,
  command: SalesShipmentLogisticsEdit,
) =>
  apiClient.put<SalesShipmentDetail>(
    `${ORDER_SHIPMENT_BASE_PATH}/${encodeURIComponent(String(id))}/logistics`,
    command,
    options,
  )

export const deleteSalesShipment = (id: string | number, revision: number) =>
  apiClient.delete<void>(`${ORDER_SHIPMENT_BASE_PATH}/${encodeURIComponent(String(id))}`, {
    params: { revision },
    ...options,
  })

export const getSalesPayments = (params: SalesPaymentQuery) =>
  apiClient.get<OrderPage<SalesPaymentSummary>>(ORDER_PAYMENT_BASE_PATH, { params, ...options })

export const getSalesPayment = (id: string | number) =>
  apiClient.get<SalesPaymentDetail>(
    `${ORDER_PAYMENT_BASE_PATH}/${encodeURIComponent(String(id))}`,
    options,
  )

export const getSalesRefunds = (params: SalesRefundQuery) =>
  apiClient.get<OrderPage<SalesRefundSummary>>(ORDER_REFUND_BASE_PATH, { params, ...options })

export const getSalesRefund = (id: string | number) =>
  apiClient.get<SalesRefundDetail>(
    `${ORDER_REFUND_BASE_PATH}/${encodeURIComponent(String(id))}`,
    options,
  )

export const deleteSalesRefund = (id: string | number, revision: number) =>
  apiClient.delete<void>(`${ORDER_REFUND_BASE_PATH}/${encodeURIComponent(String(id))}`, {
    params: { revision },
    ...options,
  })

export const getFundDocuments = (params: FundDocumentQuery) =>
  apiClient.get<OrderPage<FundDocumentSummary>>(ORDER_FUND_DOCUMENT_BASE_PATH, {
    params,
    ...options,
  })

export const getFundDocument = (id: string | number) =>
  apiClient.get<FundDocumentDetail>(
    `${ORDER_FUND_DOCUMENT_BASE_PATH}/${encodeURIComponent(String(id))}`,
    options,
  )

export const deleteFundDocument = (id: string | number, revision: number) =>
  apiClient.delete<void>(`${ORDER_FUND_DOCUMENT_BASE_PATH}/${encodeURIComponent(String(id))}`, {
    params: { revision },
    ...options,
  })

export interface OrderFulfillmentStatus {
  orderId: string | number
  orderRevision: number
  warehouseId: string | number | null
  executionId: string | null
  status: 'NOT_STARTED' | 'PREPARED' | 'EXECUTING' | 'ERP_CONFIRMED' | 'COMPLETED' | 'REVIEW'
  stockOutId: string | number | null
  stockOutNo: string | null
  stockOutTime: string | null
  lastError: string | null
}
export interface OrderWarehouseOption {
  id: string | number
  warehouseName: string
  /** 仓库归属地区编码，用于和订单客户归属地区匹配。 */
  regionCode?: string | null
}
export const getOrderFulfillment = (id: string | number) =>
  apiClient.get<OrderFulfillmentStatus>(
    `${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}/fulfillment`,
  )
export const getOrderWarehouseOptions = (id: string | number) =>
  apiClient.get<OrderWarehouseOption[]>(
    `${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}/warehouse-options`,
  )
export const selectOrderWarehouse = (
  id: string | number,
  warehouseId: string | number,
  revision: number,
) =>
  apiClient.put<OrderFulfillmentStatus>(
    `${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}/warehouse-selection`,
    { warehouseId, revision },
  )
export const executeOrderFulfillment = (id: string | number, command: SalesOrderStockOutCommand) =>
  apiClient.post<OrderFulfillmentStatus>(
    `${ORDER_BASE_PATH}/${encodeURIComponent(String(id))}/fulfillment/execute`,
    command,
  )

export interface FulfillmentQueueItem {
  orderId: string
  orderNo: string
  warehouseId: string
  warehouseName: string | null
  outboundStatus: string
  revision: number
}
export interface FulfillmentQueueDetail {
  order: FulfillmentQueueItem
  execution: OrderFulfillmentStatus
  lines: {
    productCode: string | null
    skuCode: string | null
    productName: string | null
    unitCode: string | null
    quantity: number
  }[]
}
export const listFulfillmentQueue = (params: {
  begin: number
  step: number
  keyword?: string
  outboundStatus?: string
}) => apiClient.get<OrderPage<FulfillmentQueueItem>>('/orders/fulfillments', { params })
export const getFulfillmentQueueDetail = (id: string) =>
  apiClient.get<FulfillmentQueueDetail>(`/orders/fulfillments/${encodeURIComponent(id)}`)
