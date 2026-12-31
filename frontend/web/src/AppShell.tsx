import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Bookmark, ChartNoAxesColumn, GraduationCap, Home, Library, Menu, PanelLeft, Search, Settings, Sparkles, Target } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarProvider, useSidebar } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';

const mainNav = [
  { path: '/', label: 'Tổng quan', short: 'Học', icon: Home },
  { path: '/library', label: 'Thư viện', short: 'Thư viện', icon: Library },
  { path: '/review', label: 'Ôn tập', short: 'Ôn tập', icon: Bookmark },
  { path: '/quiz', label: 'Kiểm tra', short: 'Kiểm tra nhanh', icon: Target },
  { path: '/mock', label: 'Thi thử JLPT', short: 'Thi thử JLPT', icon: GraduationCap },
  { path: '/progress', label: 'Tiến độ', short: 'Tiến độ', icon: ChartNoAxesColumn },
];
const settingsNav = { path: '/settings', label: 'Cài đặt', short: 'Cài đặt', icon: Settings };
const phoneTabs = ['/', '/library', '/review', '/progress'];

const routeNames: Record<string, string> = {
  '/': 'Tổng quan', '/library': 'Thư viện học tập', '/review': 'Danh sách ôn tập', '/review/session': 'Phiên ôn tập',
  '/quiz': 'Kiểm tra', '/mock': 'Thi thử JLPT', '/progress': 'Tiến độ học tập', '/settings': 'Cài đặt', '/auth': 'Tài khoản',
  '/welcome': 'Bắt đầu hành trình', '/onboarding/level': 'Chọn cấp độ', '/onboarding/goal': 'Mục tiêu học tập', '/onboarding/done': 'Lộ trình sẵn sàng',
};

function routeName(pathname: string) {
  if (pathname.startsWith('/quiz/results/') || pathname.startsWith('/progress/attempts/')) return 'Kết quả luyện tập';
  if (pathname.startsWith('/learn/')) return 'Bài học';
  return routeNames[pathname] ?? 'Không gian học tập';
}

type Profile = { name: string; level: string };

const Initial = ({ name }: { name: string }) => <Avatar size="lg" aria-hidden="true">
  <AvatarFallback className="bg-secondary font-bold text-secondary-foreground">{name.slice(0, 1)}</AvatarFallback></Avatar>;

const BrandMark = () => <span aria-hidden="true"
  className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary font-jp text-xl font-bold text-primary-foreground shadow-md shadow-primary/20">言</span>;

function AppSidebar({ profile: { name, level }, dueCount }: { profile: Profile; dueCount: number }) {
  const { pathname } = useLocation();
  const { state, toggleSidebar } = useSidebar();
  const expanded = state === 'expanded';
  const item = ({ path, label, icon: Icon }: typeof settingsNav) => {
    const isActive = path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);
    const due = path === '/review' && dueCount > 0;
    return <SidebarMenuItem key={path}>
      <SidebarMenuButton isActive={isActive} tooltip={label} render={<NavLink to={path} end={path === '/'}/>}
        aria-label={due ? `${label}, ${dueCount} mục cần ôn hôm nay` : undefined}>
        <Icon aria-hidden="true"/><span>{label}</span>
      </SidebarMenuButton>
      {due && <SidebarMenuBadge aria-hidden="true">{dueCount}</SidebarMenuBadge>}
    </SidebarMenuItem>;
  };
  return <Sidebar collapsible="icon" aria-label="Thanh bên">
    <SidebarHeader>
      <Link to="/" aria-label="Kotoba — về tổng quan" className="flex items-center gap-3 rounded-lg p-0.5 text-sm font-bold tracking-wider text-foreground">
        <BrandMark/>
        {expanded && <span className="grid leading-tight">KOTOBA<small className="font-jp text-xs font-normal tracking-normal text-muted-foreground">日本語を学ぼう</small></span>}
      </Link>
    </SidebarHeader>
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupLabel>HỌC TẬP</SidebarGroupLabel>
        <SidebarGroupContent>
          <nav aria-label="Điều hướng chính"><SidebarMenu>{mainNav.map(item)}</SidebarMenu></nav>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
    <SidebarFooter>
      <SidebarMenu>{item(settingsNav)}</SidebarMenu>
      {expanded && <div className="rounded-xl border border-sidebar-border bg-accent p-4 text-xs text-muted-foreground [@media(max-height:760px)]:hidden">
        <Sparkles className="size-4 text-primary" aria-hidden="true"/>
        <b className="mt-2 block text-[13px] text-foreground">Học một chút mỗi ngày</b>
        <p className="mt-1 leading-normal">Kiên trì sẽ tạo nên khác biệt.</p>
      </div>}
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" tooltip={name} render={<Link to="/settings"/>} data-profile="" aria-label={`Hồ sơ ${name}, cấp độ ${level}`}>
            <Initial name={name}/>
            <span className="grid leading-tight"><b className="truncate text-foreground">{name}</b><small className="text-xs">Mục tiêu {level}</small></span>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton tooltip="Mở rộng" onClick={toggleSidebar} aria-expanded={expanded} aria-label={expanded ? 'Thu gọn điều hướng' : 'Mở rộng điều hướng'}>
            <PanelLeft aria-hidden="true"/><span>Thu gọn</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  </Sidebar>;
}

function PhoneNav({ dueCount }: { dueCount: number }) {
  const navigate = useNavigate();
  const tab = `relative flex min-h-13 min-w-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold text-muted-foreground
    aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground aria-expanded:bg-secondary aria-expanded:text-secondary-foreground`;
  return <nav data-slot="phone-nav" aria-label="Điều hướng di động"
    className="fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-40 flex h-17 items-center justify-around rounded-2xl border border-border bg-card/95 px-2 shadow-xl shadow-foreground/15 backdrop-blur-lg md:hidden">
    {mainNav.filter(item => phoneTabs.includes(item.path)).map(({ path, short, icon: Icon }) => {
      const due = path === '/review' && dueCount > 0;
      return <NavLink key={path} to={path} end={path === '/'} className={tab} aria-label={due ? `${short}, ${dueCount} mục cần ôn hôm nay` : undefined}>
        <Icon size={19} aria-hidden="true"/>{short}
        {due && <span aria-hidden="true" className="absolute top-1 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] text-primary-foreground">{dueCount}</span>}
      </NavLink>;
    })}
    <DropdownMenu>
      <DropdownMenuTrigger className={tab}><Menu size={19} aria-hidden="true"/>Thêm</DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" sideOffset={14} className="w-52">
        {[...mainNav.filter(item => !phoneTabs.includes(item.path)), settingsNav].map(({ path, short, icon: Icon }) =>
          <DropdownMenuItem key={path} onClick={() => navigate(path)}><Icon aria-hidden="true"/>{short}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  </nav>;
}

function Topbar({ profile: { name, level }, onLevel }: { profile: Profile; onLevel: (level: string) => void }) {
  const { pathname } = useLocation();
  return <header data-slot="topbar"
    className="sticky top-0 z-30 flex h-17 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-lg md:px-[clamp(20px,3.2vw,46px)]">
    <Link to="/" aria-label="Kotoba — về tổng quan" className="flex items-center gap-2.5 text-sm font-bold tracking-wider md:hidden"><BrandMark/>KOTOBA</Link>
    <Breadcrumb aria-label="Vị trí hiện tại" className="hidden md:block">
      <BreadcrumbList className="text-[13px]">
        <BreadcrumbItem>Không gian học tập</BreadcrumbItem>
        <BreadcrumbSeparator/>
        <BreadcrumbItem><BreadcrumbPage className="font-semibold">{routeName(pathname)}</BreadcrumbPage></BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
    <div className="flex items-center gap-2">
      <Button variant="ghost" size="icon" className="max-sm:hidden" aria-label="Tìm bài học" nativeButton={false} render={<Link to="/library"/>}><Search aria-hidden="true"/></Button>
      <label data-slot="target-level" className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><span className="max-sm:sr-only">Mục tiêu JLPT</span>
        <NativeSelect className="w-fit" value={level} onChange={event => onLevel(event.target.value)}>
          {['N5', 'N4', 'N3', 'N2', 'N1'].map(value => <NativeSelectOption key={value}>{value}</NativeSelectOption>)}
        </NativeSelect>
      </label>
      <Link to="/settings" className="rounded-full" aria-label={`Cài đặt hồ sơ, ${name}`}><Initial name={name}/></Link>
    </div>
  </header>;
}

// The frame around every page: sidebar on wide screens, tab bar on phones.
export function AppShell({ profile, dueCount, onLevel, notice, children }: {
  profile: Profile; dueCount: number; onLevel: (level: string) => void; notice: ReactNode; children: ReactNode;
}) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(() => !window.matchMedia('(min-width: 761px) and (max-width: 1024px)').matches);
  useEffect(() => { document.getElementById('main-content')?.focus({ preventScroll: true }); }, [pathname]);
  return <TooltipProvider>
    <SidebarProvider open={open} onOpenChange={setOpen}>
      <a href="#main-content" className="fixed top-3 left-4 z-50 -translate-y-20 rounded-lg border-2 border-ring bg-card px-4 py-3 font-semibold focus:translate-y-0">Bỏ qua điều hướng</a>
      <AppSidebar profile={profile} dueCount={dueCount}/>
      <SidebarInset className="min-w-0">
        <Topbar profile={profile} onLevel={onLevel}/>
        {notice}
        <div id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pt-7 pb-28 outline-none md:px-[clamp(20px,3.2vw,46px)] md:py-10">{children}</div>
        <PhoneNav dueCount={dueCount}/>
      </SidebarInset>
    </SidebarProvider>
  </TooltipProvider>;
}
