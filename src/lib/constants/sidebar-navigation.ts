import { siteConfig } from '@/app/siteConfig';
import {
  File,
  FileText,
  Home,
  LayoutDashboard,
  ListChecks,
  Mail,
  MessageSquare,
  Package,
  Send,
  Shirt,
  Store,
  TrendingUp,
  Users,
  type LucideIcon
} from 'lucide-react';
import { ADMIN, USER, UserRole } from '../routes/types';

/**
 * Navigation item interface for role-based access control
 */
export interface NavigationItem {
  title: string;
  url?: string;
  icon: LucideIcon;
  roles?: readonly UserRole[];
  isActive?: boolean;
  items?: ReadonlyArray<{
    title: string;
    url: string;
  }>;
}

/**
 * Navigation section interface
 */
export interface NavigationSection {
  label: string;
  type: 'collapsible' | 'link';
  hideWhenIcon?: boolean;
  items: NavigationItem[];
}

/**
 * Role-based navigation configuration
 * Each navigation item specifies which roles can access it
 */
export const NAVIGATION_ITEMS: NavigationSection[] = [
  /* {
    label: "Platform",
    type: "collapsible",
    items: [
      {
        title: "Playground",
        icon: TerminalSquare,
        isActive: true,
        items: [
          { title: "History", url: "#" },
          { title: "Starred", url: "#" },
          { title: "Settings", url: "#" },
        ],
      },
    ],
  }, */
  {
    label: "Main",
    type: "link",
    items: [
      {
        title: "Home",
        url: siteConfig.baseLinks.home,
        icon: Home,
        roles: [USER, ADMIN],
      },
      {
        title: "Try on",
        url: siteConfig.baseLinks.try,
        icon: Shirt,
        roles: [USER, ADMIN],
      },
      {
        title: "Shops",
        url: siteConfig.baseLinks.shops,
        icon: Store,
        roles: [USER, ADMIN],
      },
      {
        title: "Files",
        url: siteConfig.baseLinks.files,
        icon: File,
        roles: [ADMIN],
      },
    ],
  },
  {
    label: "Admin",
    type: "link",
    items: [
      {
        title: "Overview",
        url: siteConfig.baseLinks.admin.dashboard,
        icon: LayoutDashboard,
        roles: [ADMIN],
      },
      {
        title: "All Shops",
        url: siteConfig.baseLinks.admin.shops,
        icon: Store,
        roles: [ADMIN],
      },
      {
        title: "Growth",
        url: siteConfig.baseLinks.admin.growth,
        icon: TrendingUp,
        roles: [ADMIN],
      },
      {
        title: "Outbox",
        url: siteConfig.baseLinks.admin.outbox,
        icon: Mail,
        roles: [ADMIN],
      },
      {
        title: "Packages",
        url: siteConfig.baseLinks.packages,
        icon: Package,
        roles: [ADMIN],
      },
      {
        title: "Blogs",
        url: siteConfig.baseLinks.blogs,
        icon: FileText,
        roles: [ADMIN],
      },
      {
        title: "Categories",
        url: siteConfig.baseLinks.categories,
        icon: ListChecks,
        roles: [ADMIN],
      },
      {
        title: "Email Templates",
        url: '/app/email-templates',
        icon: Mail,
        roles: [ADMIN],
      },
      {
        title: "Email Campaigns",
        url: '/app/email-campaigns',
        icon: Send,
        roles: [ADMIN],
      },
      {
        title: "Users",
        url: siteConfig.baseLinks.admin.users,
        icon: Users,
        roles: [ADMIN],
      },
      {
        title: "Contact Management",
        url: '/app/contact-management',
        icon: MessageSquare,
        roles: [ADMIN],
      },
    ],
  },
];
