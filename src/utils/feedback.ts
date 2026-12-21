import { ElMessageBox, type ElMessageBoxOptions } from 'element-plus'
import { clearNotices, showNotice, publishRequestFailure, type Tone } from './feedback-state'

function notify(tone: Tone) {
  return (content: string | { message: string; duration?: number }) =>
    typeof content === 'string'
      ? showNotice(tone, content)
      : showNotice(tone, content.message, '', content.duration)
}

export const toast = {
  success: notify('success'),
  info: notify('info'),
  warning: notify('warning'),
  error(reason: unknown, fallback?: string) {
    return typeof reason === 'string' && !fallback
      ? showNotice('error', reason)
      : publishRequestFailure(reason, fallback)
  },
  closeAll: clearNotices,
}

type DialogOptions = Omit<
  ElMessageBoxOptions,
  'dangerouslyUseHTMLString' | 'customClass' | 'confirmButtonClass' | 'confirmButtonType'
> & { danger?: boolean }

// 保留 Element Plus 的输入校验、取消语义和焦点管理，统一确认按钮与弹窗层级。
function dialog(kind: 'confirm' | 'alert' | 'prompt') {
  return (message: ElMessageBoxOptions['message'], title: string, options: DialogOptions = {}) => {
    const { danger, ...props } = options
    const alert = kind === 'alert'
    const destructive =
      !alert &&
      (danger ??
        /^(确认)?(永久删除|删除|作废|放弃|禁用|停用|撤销|撤回)/.test(
          props.confirmButtonText || title,
        ))
    return ElMessageBox[kind](message, title, {
      type: kind === 'confirm' ? 'warning' : 'info',
      confirmButtonText: alert ? '知道了' : '确认',
      cancelButtonText: '取消',
      closeOnClickModal: false,
      closeOnPressEscape: true,
      ...props,
      ...(destructive && { type: 'warning', confirmButtonType: 'danger', autofocus: false }),
      customClass: 'scdp-feedback-dialog',
      dangerouslyUseHTMLString: false,
    })
  }
}

export const feedbackDialog = {
  confirm: dialog('confirm'),
  alert: dialog('alert'),
  prompt: dialog('prompt'),
}
