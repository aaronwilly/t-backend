export class MenuResponseDto {
  _id: string;
  title: string;
  url: string;
  category: string;
  description: string;
  order: number;
  active: boolean;
  icon?: string;
  parentId?: string;
  isSubmenu: boolean;
  createdAt: Date;
  updatedAt: Date;
}
