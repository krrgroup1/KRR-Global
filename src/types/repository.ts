export interface TenantScopedEntity {
  id: string;
  schoolId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface QueryFilter {
  field: string;
  operator: '==' | '!=' | '<' | '<=' | '>' | '>=' | 'array-contains' | 'in';
  value: any;
}

export interface QueryOptions {
  filters?: QueryFilter[];
  orderByField?: string;
  orderDirection?: 'asc' | 'desc';
  limitCount?: number;
}

export interface IRepository<T extends TenantScopedEntity> {
  getById(schoolId: string, id: string): Promise<T | null>;
  listBySchool(schoolId: string, options?: QueryOptions): Promise<T[]>;
  create(schoolId: string, item: T): Promise<T>;
  update(schoolId: string, id: string, updates: Partial<T>): Promise<T>;
  delete(schoolId: string, id: string): Promise<boolean>;
  exists(schoolId: string, id: string): Promise<boolean>;
}
