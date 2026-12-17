export type Store = {
  id: string;
  name: string;
  slug: string;
  aliases: string[];
  color: string;
  sort_order: number;
};

export type Category = {
  id: string;
  store_id: string;
  name: string;
  sort_order: number;
};

export type Item = {
  id: string;
  name: string;
  term: string;
  store_id: string | null;
  category_id: string | null;
  checked: boolean;
  checked_at: string | null;
  source: "app" | "alexa" | "import";
  created_at: string;
};

export type Mapping = {
  term: string;
  display_name: string;
  store_id: string;
  category_id: string | null;
  use_count: number;
  updated_at: string;
};
