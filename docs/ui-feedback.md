# 供应链后台操作反馈

业务页从 `@/utils/feedback` 引入 `toast` 和 `feedbackDialog`。全站只在 App 根组件挂载一次 FeedbackHost。样式跟随系统字体与主题，弹窗、抽屉和全屏视图共用同一套提示。

| 情况 | 入口 | 默认行为 |
| --- | --- | --- |
| 后端确认成功 | toast.success | 绿色对勾，2.4 秒 |
| 告知进度或结果 | toast.info | 蓝色信息图标，3.2 秒 |
| 用户需要注意 | toast.warning | 琥珀色感叹号，4.8 秒 |
| 操作失败 | toast.error | 红色错误图标，7 秒 |
| 操作前确认 | feedbackDialog.confirm | 展示对象、后果和动作，取消不提交 |
| 需要填写原因 | feedbackDialog.prompt | 保留校验和输入框焦点管理 |
| 必须阅读的阻断说明 | feedbackDialog.alert | 明确下一步，用户主动关闭 |
| 字段错误、空状态、数据不完整、批量结果 | 表单或业务内容区 | 保留在相关位置，允许用户核对、修正或重试 |

Toast 固定在视口顶部居中，不挤占页面空间。同类同文案合并，最多同时展示三条。鼠标悬停、键盘聚焦及切换到后台时暂停倒计时。无需用户做决定时避免使用确认框。

## 新增操作

```ts
import { feedbackDialog, toast } from '@/utils/feedback'

async function removeDraft(orderNo: string) {
  try {
    await feedbackDialog.confirm(
      `删除草稿订单 ${orderNo} 后无法恢复。`,
      '删除草稿订单',
      { danger: true, confirmButtonText: '删除草稿' },
    )
    await deleteDraft(orderNo)
    toast.success('草稿订单已删除')
  } catch (reason) {
    toast.error(reason, '草稿订单删除失败，请稍后重试')
  }
}
```

## 避免重复提示

- 通用 API 客户端在认证恢复和重试结束后统一上报错误。需要捕获异常时，把原始异常对象和业务兜底文案传给 `toast.error`，保留同一异常的去重能力。取消、关闭以及中断请求不产生失败提示。
- 表单自行承担错误展示时，使用请求配置 `errorFeedback: 'inline'`。共享接口的表单可用 `inlineFailure(reason, fallback)` 判断是否已全局提示，避免多出一条相同的红色横幅。
- 后端明确保存成功后才能提示成功。若随后刷新失败，要说清保存结果，避免用户重复提交。
- 不将请求体、凭证、原始异常堆栈放进提示。不要拼接 HTML。追踪编号仅保留在请求对象与诊断日志中，提示只展示业务原因和下一步。
- 业务代码直接导入 Element Plus 消息、通知、确认框或使用浏览器原生弹窗会触发 ESLint。新增场景沿用现有入口，行为测试见 `tests/feedback.test.ts`。
