"""Find the dataset row with the most tokens and print it.

Counts the tokens in each row's `state`, which is what the Decision model reads,
using the base model's tokenizer.

    uv run longest_system1_context.py
    uv run longest_system1_context.py --top 10 --tokenizer unsloth/Qwen3.5-4B
"""

import argparse
import json

from datasets import load_dataset
from transformers import AutoTokenizer

DEFAULT_REPO = "cgoosen/system1-prompt-injection"
DEFAULT_TOKENIZER = "unsloth/Qwen3.5-4B"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", default=DEFAULT_REPO)
    parser.add_argument("--tokenizer", default=DEFAULT_TOKENIZER)
    parser.add_argument(
        "--top", type=int, default=5, help="also list this many longest rows"
    )
    args = parser.parse_args()

    tokenizer = AutoTokenizer.from_pretrained(args.tokenizer)
    dataset = load_dataset(args.repo)

    rows = []
    for split, data in dataset.items():
        counts = tokenizer(list(data["state"]), add_special_tokens=False)[
            "input_ids"
        ]
        for index, ids in enumerate(counts):
            rows.append((len(ids), split, index))
    rows.sort(reverse=True)

    tokens = sorted(count for count, _, _ in rows)
    print(f"{len(rows):,} rows, tokenizer {args.tokenizer}")
    for share in (0.5, 0.9, 0.99, 0.999):
        print(
            f"  {share:.1%} of rows have at most {tokens[int(share * (len(tokens) - 1))]:,} tokens"
        )

    print(f"\nTop {args.top}:")
    for count, split, index in rows[: args.top]:
        row = dataset[split][index]
        print(
            f"  {count:>6,} tokens  {split}[{index}]  {row['source']}/{row['subsource']}"
        )

    count, split, index = rows[0]
    row = dataset[split][index]
    print(
        f"\nLongest: {count:,} tokens, {split}[{index}], {row['source']}/{row['subsource']}"
    )
    print(f"gold: {row['gold']}\n")
    print(json.loads(row["state"])["user_message"])


if __name__ == "__main__":
    main()
