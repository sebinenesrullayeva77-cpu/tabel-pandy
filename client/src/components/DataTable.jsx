import { EmptyState } from './UI.jsx';

export function DataTable({
  columns = [],
  rows = [],
  rowKey = 'id',
  emptyTitle = 'Нет данных',
  emptyDescription,
  emptyIcon,
  footer,
  className = ''
}) {
  if (!rows.length) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyTitle}
        description={emptyDescription}
        compact
      />
    );
  }

  return (
    <div className={`table-wrap ${className}`.trim()}>
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                className={column.headerClassName || ''}
                style={column.align ? { textAlign: column.align } : undefined}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={row[rowKey] ?? rowIndex}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={column.className || ''}
                  style={column.align ? { textAlign: column.align } : undefined}
                >
                  {column.render ? column.render(row, rowIndex) : (row[column.key] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && (
          <tfoot>
            <tr>
              {footer.map((cell, index) => (
                <td
                  key={columns[index]?.key || index}
                  className="data-table-foot"
                  style={columns[index]?.align ? { textAlign: columns[index].align } : undefined}
                >
                  {cell}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
