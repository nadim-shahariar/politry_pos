export type AccountType = { Acc_Type_ID: number; Type_Name: string; Acc_Natuer: number };

export type AccountHead = {
  Acc_Head_ID: number;
  Acc_Type_ID: number | null;
  First_Lvl: string | null;
  Second_Lvl: string | null;
  Third_Lvl: string | null;
  Forth_Lvl: string | null;
  Fifth_Lvl: string | null;
  OP_Bal: number | null;
  OP_Date: string | null;
  Active: boolean | null;
};

export type NodeKind = "root" | "nature" | "type" | "group" | "leaf";

export type AccountTreeNode = {
  key: string;
  label: string;
  kind: NodeKind;
  typeId?: number;
  typeName?: string;
  firstLvl?: string | null;
  head?: AccountHead;
  children: AccountTreeNode[];
};

export const NATURES: { id: number; name: string }[] = [
  { id: 1, name: "Asset" },
  { id: 3, name: "Liability" },
  { id: 5, name: "Income" },
  { id: 7, name: "Expense" },
];

export const ACCOUNTS_RECEIVABLE_TYPE_ID = 15;

/**
 * Builds the Chart of Accounts tree:
 * root -> Nature (Asset/Liability/Income/Expense) -> Account Type -> account heads
 * (with a second level for heads that have a Second_Lvl).
 */
export function buildAccountTree(types: AccountType[], heads: AccountHead[]): AccountTreeNode {
  const root: AccountTreeNode = { key: "root", label: "Chart Of Account", kind: "root", children: [] };

  for (const nature of NATURES) {
    const natureNode: AccountTreeNode = {
      key: `n${nature.id}`,
      label: nature.name,
      kind: "nature",
      children: [],
    };
    const natureTypes = types.filter((t) => t.Acc_Natuer === nature.id);
    for (const t of natureTypes) {
      const typeNode: AccountTreeNode = {
        key: `t${t.Acc_Type_ID}`,
        label: t.Type_Name,
        kind: "type",
        typeId: t.Acc_Type_ID,
        typeName: t.Type_Name,
        children: [],
      };
      const typeHeads = heads.filter((h) => h.Acc_Type_ID === t.Acc_Type_ID);

      const byFirst = new Map<string, AccountHead[]>();
      for (const h of typeHeads) {
        const key = (h.First_Lvl ?? "(blank)").trim();
        const arr = byFirst.get(key) ?? [];
        arr.push(h);
        byFirst.set(key, arr);
      }
      const firstKeys = [...byFirst.keys()].sort((a, b) => a.localeCompare(b));

      for (const fk of firstKeys) {
        const group = byFirst.get(fk)!;
        const only = group[0];
        if (group.length === 1 && !only.Second_Lvl) {
          typeNode.children.push({
            key: `h${only.Acc_Head_ID}`,
            label: fk,
            kind: "leaf",
            typeId: t.Acc_Type_ID,
            typeName: t.Type_Name,
            firstLvl: only.First_Lvl,
            head: only,
            children: [],
          });
        } else {
          const groupNode: AccountTreeNode = {
            key: `g${t.Acc_Type_ID}:${fk}`,
            label: fk,
            kind: "group",
            typeId: t.Acc_Type_ID,
            typeName: t.Type_Name,
            firstLvl: only.First_Lvl,
            children: [],
          };
          for (const h of group) {
            groupNode.children.push({
              key: `h${h.Acc_Head_ID}`,
              label: (h.Second_Lvl ?? h.First_Lvl ?? "").trim() || "(blank)",
              kind: "leaf",
              typeId: t.Acc_Type_ID,
              typeName: t.Type_Name,
              firstLvl: h.First_Lvl,
              head: h,
              children: [],
            });
          }
          typeNode.children.push(groupNode);
        }
      }
      natureNode.children.push(typeNode);
    }
    root.children.push(natureNode);
  }
  return root;
}

/** Returns a flat list of every node key along the path to a given leaf. */
export function keysToReveal(root: AccountTreeNode, headId: number): string[] {
  const keys: string[] = [];
  const walk = (node: AccountTreeNode, path: string[]): boolean => {
    const next = node.key === "root" ? [...path, node.key] : [...path, node.key];
    if (node.head && Number(node.head.Acc_Head_ID) === Number(headId)) {
      keys.push(...next);
      return true;
    }
    for (const child of node.children) {
      if (walk(child, next)) return true;
    }
    return false;
  };
  walk(root, []);
  return keys;
}
