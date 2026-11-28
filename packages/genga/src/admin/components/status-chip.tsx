import { Chip } from '@heroui/react';
import type { DocumentStatus } from '../../types';
import { labels } from '../labels';

const STATUS_COLORS: Record<DocumentStatus, 'default' | 'success' | 'warning'> = {
  draft: 'default',
  published: 'success',
  changed: 'warning',
};

export function StatusChip({ status }: { status: DocumentStatus }) {
  return (
    <Chip size="sm" variant="soft" color={STATUS_COLORS[status]}>
      {labels().statuses[status]}
    </Chip>
  );
}
