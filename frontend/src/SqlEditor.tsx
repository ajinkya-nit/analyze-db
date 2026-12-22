import { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { MySQL, PostgreSQL, sql } from '@codemirror/lang-sql';
import { EditorView } from '@codemirror/view';
import type { SchemaObject } from './api';

const accessibleEditor = EditorView.contentAttributes.of({
  'aria-label': 'SQL query',
  'aria-multiline': 'true',
  spellcheck: 'false',
});

export default function SqlEditor({ value, onChange, engine, database, objects, theme }: {
  value: string;
  onChange: (value: string) => void;
  engine: 'mysql' | 'postgresql';
  database: string;
  objects: SchemaObject[];
  theme: 'light' | 'dark';
}) {
  const extensions = useMemo(() => {
    const namespaces: Record<string, Record<string, string[]>> = Object.create(null);
    for (const object of objects) {
      const tables = namespaces[object.schema_name] ??= Object.create(null);
      tables[object.object_name] = (object.metadata.columns ?? []).map(column => column.columnName);
    }
    return [
      accessibleEditor,
      EditorView.lineWrapping,
      sql({
        dialect: engine === 'mysql' ? MySQL : PostgreSQL,
        schema: namespaces,
        defaultSchema: engine === 'mysql' ? database : 'public',
      }),
    ];
  }, [objects, engine, database]);
  return <CodeMirror className="sql-editor" value={value} onChange={onChange} theme={theme}
    minHeight="200px" maxHeight="550px" extensions={extensions}
    placeholder={'SELECT *\nFROM your_table\nWHERE id = 1'} indentWithTab={false}/>;
}
