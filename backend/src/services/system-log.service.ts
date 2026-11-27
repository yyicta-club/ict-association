/**
 * 系统日志落库（system_logs 表）。
 *
 * 安全约定：
 * - 日志写入失败绝不影响主流程，异常只打印到控制台
 * - 绝不记录密码、密码哈希与 token
 */
import { defaultDbStore } from '../db'
import type { DbStore } from '../db'
import { describeError, sanitizeLogDetail } from '../utils/log'

export type SystemLogInput = {
  level: 'INFO' | 'WARN' | 'ERROR'
  /** 操作名，如 管理员登录 / 创建管理员 */
  operation: string
  /** 模块名，如 auth / user / article / category / tag / comment / banner */
  module: string
  /** 操作者 admins.id；游客或系统操作为 null */
  operatorId: number | null
  ip: string
  requestPath: string
  statusCode: number
  /** 详情：参数摘要（务必脱敏，不存密码） */
  detail: string | null
}

/**
 * 判断是否为 system_logs.operator_id 的外键约束失败。
 *
 * 场景：操作者账户已被删除，但 token 尚未过期，
 * 此时写入 operator_id 会触发 ER_NO_REFERENCED_ROW_2。
 */
function isOperatorForeignKeyError(error: unknown): boolean {
  if (error && typeof error === 'object' && 'code' in error) {
    return (error as { code?: unknown }).code === 'ER_NO_REFERENCED_ROW_2'
  }
  return false
}

/**
 * 写入一条系统日志。
 *
 * 写入失败只记录到控制台，不向上抛出，避免审计日志拖垮业务接口。
 * 外键冲突时降级为"操作者置空"再写一次，尽量保住审计记录。
 *
 * @param input 日志内容
 * @param store 数据库句柄（默认直连连接池；测试可注入假实现以隔离真实数据库）
 */
export async function recordSystemLog(
  input: SystemLogInput,
  store: DbStore = defaultDbStore,
): Promise<void> {
  try {
    await store.execute(
      `INSERT INTO system_logs (level, operation, module, operator_id, ip, request_path, status_code, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.level,
        input.operation,
        input.module,
        input.operatorId,
        input.ip,
        input.requestPath,
        input.statusCode,
        sanitizeLogDetail(input.detail),
      ],
    )
  } catch (error) {
    if (input.operatorId !== null && isOperatorForeignKeyError(error)) {
      // 操作者已不存在：置空 operator_id 再写一次，保留审计记录
      try {
        await store.execute(
          `INSERT INTO system_logs (level, operation, module, operator_id, ip, request_path, status_code, detail)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`,
          [
            input.level,
            input.operation,
            input.module,
            input.ip,
            input.requestPath,
            input.statusCode,
            sanitizeLogDetail(input.detail),
          ],
        )
        return
      } catch (fallbackError) {
        // 只打印脱敏后的错误描述：驱动异常的 message 里可能带 SQL、参数与内部路径
        console.error(
          `[system-logs] 写入系统日志失败（已忽略，不影响主流程）: ${describeError(fallbackError)}`,
        )
      }
      return
    }
    console.error(`[system-logs] 写入系统日志失败（已忽略，不影响主流程）: ${describeError(error)}`)
  }
}
