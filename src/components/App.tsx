import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

// Custom Table Node Component
const TableNode = ({ data }) => {
  return (
    <div className="table-node">
      <Handle type="target" position={Position.Left} />
      <div className="table-node-header">{data.label}</div>
      <div className="table-node-fields">
        {data.fields &&
          data.fields.map((field, index) => (
            <div key={index} className="table-node-field">
              <span className="field-name">{field.name}</span>
              <span className="field-type">{field.type}</span>
            </div>
          ))}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
};

const nodeTypes = {
  custom: TableNode,
};

function App() {
  const [yamlContent, setYamlContent] = useState(`users:
  fields:
    id: text(required, unique)
    name: text(required)
    email: text(required, unique, index)
    age: number(min=0, max=120)
    is_active: bool(default=true)
    created_at: datetime(required)
    posts: relation(posts, multiple)

posts:
  fields:
    id: text(required, unique)
    title: text(required, max=200)
    content: text()
    author: relation(users, required)
    published: bool(default=false)
    created_at: datetime(required)

  operations:
    - insert:
        id: "@uuid"
        title: "Welcome Post"
        content: "This is the first post"
        author: "@ref(users.email='admin@example.com')"
        published: true
        created_at: "@now"`);

  const [showModal, setShowModal] = useState(false);
  const [generatedCode, setGeneratedCode] = useState("");
  const [showToast, setShowToast] = useState(false);
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  // Parse YAML and generate nodes/edges for ReactFlow
  const updateDiagram = useCallback(() => {
    try {
      const parsed = jsyaml.load(yamlContent);
      if (!parsed) return;

      const newNodes = [];
      const newEdges = [];
      const tableNames = Object.keys(parsed);

      // Create nodes
      tableNames.forEach((tableName, index) => {
        const table = parsed[tableName];
        const fields = [];

        if (table.fields) {
          Object.entries(table.fields).forEach(([fieldName, fieldType]) => {
            const typeMatch = fieldType.match(/^(\w+)/);
            fields.push({
              name: fieldName,
              type: typeMatch ? typeMatch[1] : fieldType,
            });
          });
        }

        newNodes.push({
          id: tableName,
          type: "custom",
          position: { x: 0, y: 0 },
          data: { label: tableName, fields },
        });
      });

      // Create edges based on relations
      tableNames.forEach((tableName) => {
        const table = parsed[tableName];
        if (table.fields) {
          Object.entries(table.fields).forEach(([fieldName, fieldType]) => {
            if (fieldType.includes("relation(")) {
              const targetMatch = fieldType.match(/relation\(([^,)]+)/);
              if (targetMatch) {
                const targetTable = targetMatch[1];
                const isMultiple = fieldType.includes("multiple");
                newEdges.push({
                  id: `${tableName}-${fieldName}-${targetTable}`,
                  source: tableName,
                  target: targetTable,
                  type: isMultiple ? "default" : "straight",
                  animated: isMultiple,
                  style: { stroke: "#6358ee", strokeWidth: isMultiple ? 3 : 2 },
                });
              }
            }
          });
        }
      });

      // Auto-layout using dagre
      const dagreGraph = new dagre.graphlib.Graph();
      dagreGraph.setDefaultEdgeLabel(() => ({}));
      dagreGraph.setGraph({ rankdir: "LR", nodesep: 100, ranksep: 150 });

      newNodes.forEach((node) => {
        dagreGraph.setNode(node.id, { width: 250, height: 150 });
      });

      newEdges.forEach((edge) => {
        dagreGraph.setEdge(edge.source, edge.target);
      });

      dagre.layout(dagreGraph);

      newNodes.forEach((node) => {
        const nodeWithPosition = dagreGraph.node(node.id);
        node.position = {
          x: nodeWithPosition.x - 125,
          y: nodeWithPosition.y - 75,
        };
      });

      setNodes(newNodes);
      setEdges(newEdges);
    } catch (error) {
      console.error("Error parsing YAML:", error);
    }
  }, [yamlContent, setNodes, setEdges]);

  // Update diagram when YAML changes (with debounce)
  useEffect(() => {
    const timeoutId = setTimeout(updateDiagram, 500);
    return () => clearTimeout(timeoutId);
  }, [yamlContent, updateDiagram]);

  // Keyboard shortcuts for field types
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "f") {
        e.preventDefault();
        document.querySelector(".field-type-button")?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Insert template functions
  const insertFieldType = (type) => {
    const templates = {
      text: "field_name: text()",
      number: "field_name: number()",
      bool: "field_name: bool()",
      email: "field_name: email()",
      url: "field_name: url()",
      datetime: "field_name: datetime()",
      json: "field_name: json()",
      select: "field_name: select(options=[option1, option2])",
      file: "field_name: file()",
      editor: "field_name: editor()",
      relation: "field_name: relation(table_name)",
    };

    const textarea = document.querySelector(".yaml-editor");
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    const template = templates[type];

    const newText =
      text.substring(0, start) + "\n    " + template + text.substring(end);
    setYamlContent(newText);

    setTimeout(() => {
      textarea.focus();
      const fieldNameStart = newText.indexOf("field_name", start);
      textarea.setSelectionRange(fieldNameStart, fieldNameStart + 10);
    }, 0);
  };

  const insertModifier = (modifier) => {
    const textarea = document.querySelector(".yaml-editor");
    const start = textarea.selectionStart;
    const text = textarea.value;

    const lineStart = text.lastIndexOf("\n", start - 1) + 1;
    const lineEnd = text.indexOf("\n", start);
    const line = text.substring(
      lineStart,
      lineEnd === -1 ? text.length : lineEnd,
    );

    if (line.includes(":") && !line.includes("operations:")) {
      let newLine = line;
      if (line.includes("()")) {
        newLine = line.replace("()", `(${modifier})`);
      } else if (line.includes("(") && line.includes(")")) {
        newLine = line.replace(")", `, ${modifier})`);
      } else {
        newLine = line + `(${modifier})`;
      }

      const newText =
        text.substring(0, lineStart) +
        newLine +
        text.substring(lineEnd === -1 ? text.length : lineEnd);
      setYamlContent(newText);
    }
  };

  const insertOperation = (operation) => {
    const templates = {
      insert: `  - insert:
      field_name: "value"`,
      update: `  - update:
      filter: { field_name: "value" }
      data: { field_name: "new_value" }`,
      delete: `  - delete:
      filter: { field_name: "value" }`,
      bulk_insert: `  - bulk_insert:
      records:
        - field_name: "value1"
        - field_name: "value2"`,
    };

    const textarea = document.querySelector(".yaml-editor");
    const start = textarea.selectionStart;
    const text = textarea.value;

    const beforeCursor = text.substring(0, start);
    const lines = beforeCursor.split("\n");
    let currentTable = null;

    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].match(/^\w+:$/)) {
        currentTable = lines[i].replace(":", "");
        break;
      }
    }

    if (currentTable) {
      const tablePattern = new RegExp(
        `${currentTable}:[\\s\\S]*?(?=\\n\\w+:|$)`,
      );
      const tableMatch = text.match(tablePattern);

      if (tableMatch) {
        const tableContent = tableMatch[0];
        if (!tableContent.includes("operations:")) {
          const insertPoint = tableMatch.index + tableContent.length;
          const newText =
            text.substring(0, insertPoint) +
            "\n  operations:\n" +
            templates[operation] +
            text.substring(insertPoint);
          setYamlContent(newText);
        } else {
          const operationsIndex = text.indexOf("operations:", tableMatch.index);
          const nextTableIndex = text.indexOf("\n", operationsIndex);
          const insertPoint = text.indexOf("\n", nextTableIndex + 1);
          const newText =
            text.substring(0, insertPoint) +
            "\n" +
            templates[operation] +
            text.substring(insertPoint);
          setYamlContent(newText);
        }
      }
    }
  };

  const generateMigration = () => {
    try {
      const parsed = jsyaml.load(yamlContent);
      if (!parsed) {
        alert("Please enter valid YAML content");
        return;
      }

      let upCode = "";
      let downCode = "";

      Object.entries(parsed).forEach(([tableName, tableData]) => {
        // Generate collection creation
        upCode += `        // Create ${tableName} collection\n`;
        upCode += `        collection := &models.Schema{\n`;
        upCode += `            System: false,\n`;
        upCode += `            Id:     "",\n`;
        upCode += `            Name:   "${tableName}",\n`;
        upCode += `            Type:   models.CollectionTypeBase,\n`;
        upCode += `            ListRule: types.Pointer(""),\n`;
        upCode += `            ViewRule: types.Pointer(""),\n`;
        upCode += `            CreateRule: types.Pointer(""),\n`;
        upCode += `            UpdateRule: types.Pointer(""),\n`;
        upCode += `            DeleteRule: types.Pointer(""),\n`;
        upCode += `            Options: &models.CollectionOptions{},\n`;
        upCode += `        }\n\n`;

        if (tableData.fields) {
          upCode += `        // Add fields\n`;
          upCode += `        collection.Schema = schema.NewSchema(\n`;

          Object.entries(tableData.fields).forEach(
            ([fieldName, fieldType], index, arr) => {
              upCode += `            &schema.SchemaField{\n`;
              upCode += `                Name: "${fieldName}",\n`;

              // Parse field type
              const typeMatch = fieldType.match(/^(\w+)/);
              const type = typeMatch ? typeMatch[1] : "text";

              // Map to Pocketbase types
              const typeMap = {
                text: "schema.FieldTypeText",
                number: "schema.FieldTypeNumber",
                bool: "schema.FieldTypeBool",
                email: "schema.FieldTypeEmail",
                url: "schema.FieldTypeUrl",
                datetime: "schema.FieldTypeDate",
                json: "schema.FieldTypeJson",
                select: "schema.FieldTypeSelect",
                file: "schema.FieldTypeFile",
                editor: "schema.FieldTypeEditor",
                relation: "schema.FieldTypeRelation",
              };

              upCode += `                Type: ${typeMap[type] || "schema.FieldTypeText"},\n`;

              // Add field options
              if (fieldType.includes("required")) {
                upCode += `                Required: true,\n`;
              }
              if (fieldType.includes("unique")) {
                upCode += `                Unique: true,\n`;
              }

              // Handle specific type options
              if (type === "relation") {
                const targetMatch = fieldType.match(/relation\(([^,)]+)/);
                if (targetMatch) {
                  upCode += `                Options: &schema.RelationOptions{\n`;
                  upCode += `                    CollectionId: "${targetMatch[1]}",\n`;
                  if (fieldType.includes("multiple")) {
                    upCode += `                    MaxSelect: types.Pointer(999),\n`;
                  } else {
                    upCode += `                    MaxSelect: types.Pointer(1),\n`;
                  }
                  upCode += `                },\n`;
                }
              } else if (type === "text" || type === "editor") {
                const maxMatch = fieldType.match(/max=(\d+)/);
                const minMatch = fieldType.match(/min=(\d+)/);
                if (maxMatch || minMatch) {
                  upCode += `                Options: &schema.TextOptions{\n`;
                  if (minMatch)
                    upCode += `                    Min: types.Pointer(${minMatch[1]}),\n`;
                  if (maxMatch)
                    upCode += `                    Max: types.Pointer(${maxMatch[1]}),\n`;
                  upCode += `                },\n`;
                }
              } else if (type === "number") {
                const maxMatch = fieldType.match(/max=([\d.]+)/);
                const minMatch = fieldType.match(/min=([\d.]+)/);
                if (maxMatch || minMatch) {
                  upCode += `                Options: &schema.NumberOptions{\n`;
                  if (minMatch)
                    upCode += `                    Min: types.Pointer(${minMatch[1]}),\n`;
                  if (maxMatch)
                    upCode += `                    Max: types.Pointer(${maxMatch[1]}),\n`;
                  upCode += `                },\n`;
                }
              }

              upCode += `            }`;
              if (index < arr.length - 1) upCode += `,`;
              upCode += `\n`;
            },
          );

          upCode += `        )\n\n`;
        }

        upCode += `        if err := app.Dao().SaveCollection(collection); err != nil {\n`;
        upCode += `            return err\n`;
        upCode += `        }\n\n`;

        // Handle operations
        if (tableData.operations && tableData.operations.length > 0) {
          upCode += `        // Execute operations for ${tableName}\n`;
          upCode += `        collection, _ = app.Dao().FindCollectionByNameOrId("${tableName}")\n\n`;

          tableData.operations.forEach((op) => {
            if (op.insert) {
              upCode += `        // Insert record\n`;
              upCode += `        record := models.NewRecord(collection)\n`;
              Object.entries(op.insert).forEach(([key, value]) => {
                if (value === "@now") {
                  upCode += `        record.Set("${key}", time.Now())\n`;
                } else if (value === "@uuid") {
                  upCode += `        record.Set("${key}", security.RandomString(15))\n`;
                } else if (
                  typeof value === "string" &&
                  value.startsWith("@ref")
                ) {
                  upCode += `        // TODO: Resolve reference ${value}\n`;
                } else {
                  upCode += `        record.Set("${key}", ${JSON.stringify(value)})\n`;
                }
              });
              upCode += `        if err := app.Dao().SaveRecord(record); err != nil {\n`;
              upCode += `            return err\n`;
              upCode += `        }\n\n`;
            } else if (op.update) {
              upCode += `        // Update records\n`;
              const filterStr = Object.entries(op.update.filter || {})
                .map(([k, v]) => `${k} = '${v}'`)
                .join(" && ");
              upCode += `        records, _ := app.Dao().FindRecordsByFilter(\n`;
              upCode += `            "${tableName}",\n`;
              upCode += `            "${filterStr}",\n`;
              upCode += `            "",\n`;
              upCode += `            0,\n`;
              upCode += `            0,\n`;
              upCode += `        )\n`;
              upCode += `        for _, record := range records {\n`;
              Object.entries(op.update.data || {}).forEach(([key, value]) => {
                upCode += `            record.Set("${key}", ${JSON.stringify(value)})\n`;
              });
              upCode += `            app.Dao().SaveRecord(record)\n`;
              upCode += `        }\n\n`;
            } else if (op.delete) {
              upCode += `        // Delete records\n`;
              const filterStr = Object.entries(op.delete.filter || {})
                .map(([k, v]) => `${k} = '${v}'`)
                .join(" && ");
              upCode += `        records, _ := app.Dao().FindRecordsByFilter(\n`;
              upCode += `            "${tableName}",\n`;
              upCode += `            "${filterStr}",\n`;
              upCode += `            "",\n`;
              upCode += `            0,\n`;
              upCode += `            0,\n`;
              upCode += `        )\n`;
              upCode += `        for _, record := range records {\n`;
              upCode += `            app.Dao().DeleteRecord(record)\n`;
              upCode += `        }\n\n`;
            }
          });
        }

        // Generate down migration
        downCode += `        // Delete ${tableName} collection\n`;
        downCode += `        collection, err := app.Dao().FindCollectionByNameOrId("${tableName}")\n`;
        downCode += `        if err != nil {\n`;
        downCode += `            return err\n`;
        downCode += `        }\n`;
        downCode += `        if err := app.Dao().DeleteCollection(collection); err != nil {\n`;
        downCode += `            return err\n`;
        downCode += `        }\n\n`;
      });

      const fullCode = `package migrations

import (
    "github.com/pocketbase/dbx"
    "github.com/pocketbase/pocketbase/core"
    m "github.com/pocketbase/pocketbase/migrations"
    "github.com/pocketbase/pocketbase/models"
    "github.com/pocketbase/pocketbase/models/schema"
    "github.com/pocketbase/pocketbase/tools/security"
    "github.com/pocketbase/pocketbase/tools/types"
    "time"
)

func init() {
    m.Register(func(app core.App) error {
        // Up migration
${upCode}
        return nil
    }, func(app core.App) error {
        // Down migration
${downCode}
        return nil
    })
}`;

      setGeneratedCode(fullCode);
      setShowModal(true);
    } catch (error) {
      console.error("Error generating migration:", error);
      alert("Error generating migration. Please check your YAML syntax.");
    }
  };

  const copyToClipboard = () => {
    if (!generatedCode) {
      alert("Please generate migration code first");
      return;
    }
    navigator.clipboard.writeText(generatedCode).then(() => {
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
    });
  };

  const clearEditor = () => {
    if (confirm("Are you sure you want to clear the editor?")) {
      setYamlContent("");
    }
  };

  return (
    <div className="app">
      <div className="header">
        <div className="app-title">
          <div className="app-logo">PB</div>
          <div className="app-name">Pocketbase Migration Builder</div>
        </div>
        <div className="header-actions">
          <button
            className="header-button generate-btn"
            onClick={generateMigration}
          >
            Generate Migration
          </button>
          <button className="header-button copy-btn" onClick={copyToClipboard}>
            Copy
          </button>
          <button className="header-button clear-btn" onClick={clearEditor}>
            Clear
          </button>
        </div>
      </div>

      <div className="main-container">
        <div className="field-types-panel">
          <div className="field-types-title">Field Types</div>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("text")}
            tabIndex={1}
          >
            text
            <span className="shortcut">⌘F</span>
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("number")}
            tabIndex={2}
          >
            number
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("bool")}
            tabIndex={3}
          >
            bool
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("email")}
            tabIndex={4}
          >
            email
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("url")}
            tabIndex={5}
          >
            url
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("datetime")}
            tabIndex={6}
          >
            datetime
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("json")}
            tabIndex={7}
          >
            json
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("select")}
            tabIndex={8}
          >
            select
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("file")}
            tabIndex={9}
          >
            file
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("editor")}
            tabIndex={10}
          >
            editor
          </button>
          <button
            className="field-type-button"
            onClick={() => insertFieldType("relation")}
            tabIndex={11}
          >
            relation
          </button>
        </div>

        <div className="editor-panel">
          <div className="editor-header">
            <span className="editor-title">YAML Schema Editor</span>
            <div className="modifiers-row">
              <button
                className="modifier-btn"
                onClick={() => insertModifier("required")}
              >
                required
              </button>
              <button
                className="modifier-btn"
                onClick={() => insertModifier("unique")}
              >
                unique
              </button>
              <button
                className="modifier-btn"
                onClick={() => insertModifier("index")}
              >
                index
              </button>
              <button
                className="modifier-btn"
                onClick={() => insertModifier("multiple")}
              >
                multiple
              </button>
              <button
                className="modifier-btn"
                onClick={() => insertModifier("default=value")}
              >
                default
              </button>
            </div>
          </div>
          <div className="yaml-editor-wrapper">
            <textarea
              className="yaml-editor"
              value={yamlContent}
              onChange={(e) => setYamlContent(e.target.value)}
              spellCheck={false}
              placeholder="Define your schema in YAML format..."
            />
          </div>
          <div className="editor-footer">
            <button
              className="operation-btn"
              onClick={() => insertOperation("insert")}
            >
              + insert
            </button>
            <button
              className="operation-btn"
              onClick={() => insertOperation("update")}
            >
              ↻ update
            </button>
            <button
              className="operation-btn"
              onClick={() => insertOperation("delete")}
            >
              × delete
            </button>
            <button
              className="operation-btn"
              onClick={() => insertOperation("bulk_insert")}
            >
              ++ bulk_insert
            </button>
          </div>
        </div>

        <div className="canvas-panel">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            nodeTypes={nodeTypes}
            fitView
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
          >
            <Background color="#6358ee" gap={20} size={1} />
            <Controls />
          </ReactFlow>
        </div>
      </div>

      {showModal && (
        <div className="modal" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Generated Migration Code</span>
              <button
                className="modal-close"
                onClick={() => setShowModal(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <pre className="code-block">{generatedCode}</pre>
            </div>
            <div className="modal-footer">
              <button
                className="header-button copy-btn"
                onClick={copyToClipboard}
              >
                Copy to Clipboard
              </button>
              <button
                className="header-button generate-btn"
                onClick={() => setShowModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showToast && <div className="toast">✓ Code copied to clipboard!</div>}
    </div>
  );
}

export { App };
