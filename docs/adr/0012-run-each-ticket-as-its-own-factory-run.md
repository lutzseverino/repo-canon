# Run each ticket separately

Give the factory an implementation run per ticket. Keep the parent as the
shared contract and use native links for ordering. A single parent session
can be limited to one provider for all its children. That loses the model
choice on each ticket and can hold a whole specification when siblings
need different models. Separate runs also let a completed ticket merge
while an unrelated sibling waits.
