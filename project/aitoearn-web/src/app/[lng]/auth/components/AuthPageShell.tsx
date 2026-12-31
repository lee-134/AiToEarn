/**
 * AuthPageShell - 登录、注册、找回密码共用的页面骨架
 * 保持与登录页一致的视觉：点状网格背景、品牌 Logo、标题区与底部条款。
 */

'use client'

import { motion } from 'framer-motion'
import Image from 'next/image'
import Link from 'next/link'

import { useTransClient } from '@/app/i18n/client'
import logo from '@/assets/images/logo.png'

const fadeInUp = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
}

interface AuthPageShellProps {
  title: string
  subtitle: string
  children: React.ReactNode
  /** 标题下方的额外内容，例如返回登录页链接 */
  footer?: React.ReactNode
}

export function AuthPageShell({ title, subtitle, children, footer }: AuthPageShellProps) {
  const { t } = useTransClient('login')

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-muted">
      {/* 点状网格背景 */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(circle, var(--border) 1px, transparent 1px)`,
          backgroundSize: '24px 24px',
        }}
      />

      {/* 左上角 Logo */}
      <div className="absolute left-6 top-6 z-20">
        <Link
          href="/"
          className="flex items-center gap-2 text-foreground no-underline hover:opacity-80 transition-opacity"
        >
          <Image src={logo} alt="AiToEarn" width={28} height={28} />
          <span className="text-lg font-semibold tracking-tight">AiToEarn</span>
        </Link>
      </div>

      {/* 主内容区域 */}
      <div className="relative z-10 flex min-h-screen flex-col items-center justify-center px-4 py-20">
        <motion.div
          variants={fadeInUp}
          initial="initial"
          animate="animate"
          transition={{ duration: 0.2 }}
          className="w-full max-w-[400px]"
        >
          {/* 中心 Logo */}
          <div className="mb-8 flex flex-col items-center">
            <Link
              href="/"
              className="mb-6 flex h-20 w-20 items-center justify-center hover:opacity-80 transition-opacity"
            >
              <Image
                src={logo}
                alt="AiToEarn"
                width={72}
                height={72}
                className="drop-shadow-md"
              />
            </Link>
            <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
            <p className="mt-2 text-muted-foreground">{subtitle}</p>
          </div>

          {children}

          {footer}
        </motion.div>

        {/* 底部条款 */}
        <p className="mt-10 text-center text-xs text-muted-foreground/70">
          {t('termsText')}
          {' '}
          <Link
            href="/websit/terms-of-service"
            className="text-muted-foreground underline hover:text-foreground"
          >
            {t('termsOfService')}
          </Link>
          {' '}
          {t('and')}
          {' '}
          <Link
            href="/websit/privacy-policy"
            className="text-muted-foreground underline hover:text-foreground"
          >
            {t('privacyPolicy')}
          </Link>
        </p>
      </div>
    </div>
  )
}
