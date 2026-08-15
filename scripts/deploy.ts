import { ethers } from "hardhat";

async function main() {
  console.log("Deploying PraiseBoard contract...");

  const PraiseBoard = await ethers.getContractFactory("PraiseBoard");
  const praiseBoard = await PraiseBoard.deploy();

  await praiseBoard.waitForDeployment();

  const address = await praiseBoard.getAddress();
  const deployTx = praiseBoard.deploymentTransaction();
  
  // Wait for 1 confirmation to get the block number
  let blockNumber = deployTx?.blockNumber;
  if (!blockNumber && deployTx) {
    const receipt = await deployTx.wait();
    blockNumber = receipt?.blockNumber;
  }

  console.log(`PraiseBoard deployed to: ${address}`);
  console.log(`Transaction hash: ${deployTx?.hash}`);
  console.log(`Deployment block: ${blockNumber}`);
  console.log(`\nAdd this to your frontend .env.local:`);
  console.log(`NEXT_PUBLIC_CONTRACT_ADDRESS=${address}`);
  console.log(`NEXT_PUBLIC_DEPLOYMENT_BLOCK=${blockNumber}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
