import type { ReactNode } from 'react'
import styles from './PageHeader.module.scss'

export interface PageHeaderProps {
  title: ReactNode
  subtitle?: ReactNode
  trailing?: ReactNode
  /** `lg` for a root page read from arm's length, such as Home */
  size?: 'md' | 'lg'
}

export function PageHeader({ title, subtitle, trailing, size = 'md' }: PageHeaderProps) {
  return (
    <div className={size === 'lg' ? `${styles.header} ${styles.lg}` : styles.header}>
      <div className={styles.text}>
        <h1 className={styles.title}>{title}</h1>
        {subtitle != null ? <p className={styles.subtitle}>{subtitle}</p> : null}
      </div>
      {trailing != null ? <div className={styles.trailing}>{trailing}</div> : null}
    </div>
  )
}
