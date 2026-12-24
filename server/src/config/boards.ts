import 'dotenv/config';

export function getBoardIds() {
  return {
    shopping: process.env.TRELLO_BOARD_SHOPPING_LIST_ID?.trim() || null,
    todo: process.env.TRELLO_BOARD_TODO_ID?.trim() || null,
    homeschool: process.env.TRELLO_BOARD_HOMESCHOOL_ID?.trim() || null,
    chores: process.env.TRELLO_BOARD_CHORES_ID?.trim() || null,
  };
}
