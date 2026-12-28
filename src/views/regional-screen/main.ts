import { createApp } from 'vue'
import 'misans/lib/Normal/MiSansVF.min.css'
import '@fontsource-variable/noto-sans-sc'
import RegionalScreen from './RegionalScreen.vue'
import { readDisplay } from './screen'
import './screen.css'

// 独立入口隔离后台登录、菜单、请求拦截器和全局通知。正式构建移除预览数据。
async function mount() {
  const example = import.meta.env.DEV && location.search === '?preview=1'
  const read = example ? (await import('./example')).exampleDisplay : readDisplay
  createApp(RegionalScreen, { read, example }).mount('#screen')
}
void mount()
